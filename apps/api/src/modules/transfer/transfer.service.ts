import type {
  ImportTaskResult,
  TransferModule,
  TransferStatus,
  TransferTaskItem,
  TransferTaskListResult,
} from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';
import type { TransferTaskPayload } from './transfer.types';

import { randomUUID } from 'node:crypto';
import { access, unlink, writeFile } from 'node:fs/promises';

import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt } from '../../common/query.util';
import { TransferTaskListQueryDto } from './dto/transfer-task-list-query.dto';
import {
  ensureTransferStorage,
  TRANSFER_RETENTION_DAYS,
  TRANSFER_UPLOAD_SUFFIX,
  transferFilePath,
} from './transfer-storage.util';
import { TransferTaskEntity } from './transfer-task.entity';

/** 列表最多返回条数 */
const MAX_PAGE_SIZE = 200;

/** 错误明细最多写入文件的行数 */
const MAX_ERROR_ROWS = 100;

/** 导出任务最多自动重试次数 */
const MAX_EXPORT_RETRIES = 2;

/** 运行中任务超过该时长视为僵死，重新排队 */
const STALE_RUNNING_MINUTES = 10;

/**
 * 统计 CSV 内容的数据行数（不含表头）。
 *
 * 按 RFC 4180 处理引号内的逗号与换行，导出的 CSV 首行固定为表头。
 *
 * @param content CSV 文本
 */
export function countCsvRows(content: string): number {
  let inQuotes = false;
  let inRow = false;
  let rows = 0;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (char === '"') {
      if (inQuotes && content[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      inRow = true;
      continue;
    }
    if (!inQuotes && (char === '\n' || char === '\r')) {
      if (inRow) rows += 1;
      inRow = false;
      if (char === '\r' && content[index + 1] === '\n') index += 1;
      continue;
    }
    if (char !== '\uFEFF') inRow = true;
  }
  if (inRow) rows += 1;
  return Math.max(0, rows - 1);
}

/**
 * 导入导出任务服务。
 *
 * 请求侧只负责入队和落临时文件，worker 侧认领任务并调用原有
 * 导入/导出逻辑；任务记录、结果文件、错误明细与过期清理都在这里。
 */
@Injectable()
export class TransferService {
  private readonly logger = new Logger(TransferService.name);

  constructor(
    @InjectRepository(TransferTaskEntity)
    private readonly tasks: Repository<TransferTaskEntity>,
  ) {}

  /**
   * 认领一个待处理任务。
   *
   * 条件更新保证多实例下同一任务只会被一个 worker 拿到。
   *
   * @param workerId 执行实例
   */
  async claimNext(workerId: string): Promise<null | TransferTaskEntity> {
    const candidate = await this.tasks.findOne({
      order: { createTime: 'ASC' },
      where: { status: 'pending' },
    });
    if (!candidate) return null;
    const updated = await this.tasks
      .createQueryBuilder()
      .update()
      .set({
        message: '处理中',
        startedAt: new Date(),
        status: 'running',
        workerId,
      })
      .where('id = :id AND status = :status', {
        id: candidate.id,
        status: 'pending',
      })
      .execute();
    if (!updated.affected) return null;
    return {
      ...candidate,
      message: '处理中',
      startedAt: new Date(),
      status: 'running',
      workerId,
    };
  }

  /** 清理过期结果文件和错误文件，保留任务记录 */
  async cleanupExpired() {
    const rows = await this.tasks
      .createQueryBuilder('task')
      .where('task.expires_at IS NOT NULL')
      .andWhere('task.expires_at < now()')
      .andWhere('(task.file_path IS NOT NULL OR task.error_file IS NOT NULL)')
      .orderBy('task.expires_at', 'ASC')
      .take(50)
      .getMany();
    for (const row of rows) {
      await this.safeUnlink(row.filePath);
      await this.tasks.update(row.id, { errorFile: null, filePath: null });
    }
    if (rows.length > 0) {
      this.logger.log(`清理 ${rows.length} 个过期导入导出文件`);
    }
  }

  /**
   * 查询单个任务。
   *
   * @param id 任务 ID
   */
  async detail(id: string): Promise<TransferTaskItem> {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    return this.toItem(task);
  }

  /**
   * 读取导出结果文件信息。
   *
   * @param id 任务 ID
   */
  async download(id: string) {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task?.filePath) throw new NotFoundException('该任务没有结果文件');
    try {
      await access(task.filePath);
    } catch {
      throw new NotFoundException('结果文件已过期或不存在');
    }
    return { fileName: task.fileName, path: task.filePath };
  }

  /**
   * 导出入队。
   *
   * @param input 模块、文件名、操作人、筛选条件
   */
  async enqueueExport(input: {
    fileName: string;
    ip?: string;
    module: TransferModule;
    operator: AuthUser;
    query?: Record<string, unknown>;
  }): Promise<{ status: 'pending'; taskId: string }> {
    const id = randomUUID();
    const saved = await this.tasks.save(
      this.tasks.create({
        failed: 0,
        fileName: input.fileName.slice(0, 255),
        id,
        kind: 'export',
        message: '等待处理',
        module: input.module,
        operatorId: input.operator.id,
        operatorName: input.operator.name,
        payload: this.payload(input.operator, input.query, input.ip),
        status: 'pending',
        success: 0,
        total: 0,
      }),
    );
    return { status: 'pending', taskId: saved.id };
  }

  /**
   * 导入入队，先把上传内容落到临时文件。
   *
   * @param input 模块、文件名、操作人、文件内容
   */
  async enqueueImport(input: {
    buffer: Buffer;
    fileName: string;
    module: TransferModule;
    operator: AuthUser;
  }): Promise<{ status: 'pending'; taskId: string }> {
    const id = randomUUID();
    await ensureTransferStorage();
    const filePath = transferFilePath(id, TRANSFER_UPLOAD_SUFFIX);
    await writeFile(filePath, input.buffer);
    try {
      const saved = await this.tasks.save(
        this.tasks.create({
          failed: 0,
          fileName: input.fileName.slice(0, 255),
          filePath,
          id,
          kind: 'import',
          message: '等待处理',
          module: input.module,
          operatorId: input.operator.id,
          operatorName: input.operator.name,
          payload: this.payload(input.operator),
          status: 'pending',
          success: 0,
          total: 0,
        }),
      );
      return { status: 'pending', taskId: saved.id };
    } catch (error) {
      await this.safeUnlink(filePath);
      throw error;
    }
  }

  /**
   * 读取错误文件。
   *
   * @param id 任务 ID
   */
  async errorFile(id: string) {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task?.errorFile) throw new NotFoundException('该任务没有错误文件');
    return {
      content: task.errorFile,
      fileName: `${task.fileName.replace(/\.[^.]+$/, '')}-errors.csv`,
    };
  }

  /**
   * 任务失败：导出最多重试 2 次；导入不自动重试，避免重复写入。
   *
   * @param id 任务 ID
   * @param message 失败原因
   */
  async failTask(id: string, message: string) {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) return;
    const retryCount = task.retryCount + 1;
    const retryable =
      task.kind === 'export' && retryCount <= MAX_EXPORT_RETRIES;
    if (task.kind === 'export') {
      await this.safeUnlink(transferFilePath(id, '.csv'));
    }
    if (retryable) {
      await this.tasks.update(id, {
        message: `第 ${retryCount} 次失败，将重试：${message.slice(0, 450)}`,
        retryCount,
        startedAt: null,
        status: 'pending',
        workerId: null,
      });
      return;
    }
    await this.tasks.update(id, {
      filePath: null,
      finishedAt: new Date(),
      message: message.slice(0, 500),
      retryCount,
      status: 'failed',
    });
    await this.safeUnlink(task.filePath);
  }

  /**
   * 导出完成：写入 CSV 并回写统计。
   *
   * @param id 任务 ID
   * @param content CSV 内容
   */
  async finishExport(id: string, content: string) {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    await ensureTransferStorage();
    const filePath = transferFilePath(id, '.csv');
    await writeFile(filePath, content, 'utf8');
    const total = countCsvRows(content);
    await this.tasks.update(id, {
      expiresAt: this.expiresAt(),
      failed: 0,
      filePath,
      finishedAt: new Date(),
      message: `导出 ${total} 条`,
      status: 'success',
      success: total,
      total,
    });
  }

  /**
   * 导入完成：回写条数与错误文件，删除上传临时文件。
   *
   * @param id 任务 ID
   * @param result 原有导入逻辑的返回值
   */
  async finishImport(id: string, result: ImportTaskResult) {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    const failed = result.failed ?? 0;
    const success = result.success ?? 0;
    const errorFile =
      failed > 0 ? this.buildErrorCsv(result.errors ?? []) : null;
    await this.tasks.update(id, {
      errorFile,
      expiresAt: errorFile ? this.expiresAt() : null,
      failed,
      filePath: null,
      finishedAt: new Date(),
      message: `成功 ${success} 条，失败 ${failed} 条`,
      status: this.resolveStatus(success, failed),
      success,
      total: result.total ?? success + failed,
    });
    await this.safeUnlink(task.filePath);
  }

  /**
   * 分页查询任务记录。
   *
   * @param query 查询条件
   */
  async list(query: TransferTaskListQueryDto): Promise<TransferTaskListResult> {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, firstInt(query?.pageSize, 20)),
    );
    const qb = this.tasks
      .createQueryBuilder('task')
      .orderBy('task.create_time', 'DESC')
      .addOrderBy('task.id', 'ASC');
    if (query?.kind) qb.andWhere('task.kind = :kind', { kind: query.kind });
    if (query?.module) {
      qb.andWhere('task.module = :module', { module: query.module });
    }
    if (query?.status) {
      qb.andWhere('task.status = :status', { status: query.status });
    }
    const [rows, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { items: rows.map((row) => this.toItem(row)), total };
  }

  /** 把长时间停留在 running 的任务重新排队 */
  async recoverStale() {
    await this.tasks
      .createQueryBuilder()
      .update()
      .set({ startedAt: null, status: 'pending', workerId: null })
      .where("status = 'running'")
      .andWhere(
        `started_at < now() - interval '${STALE_RUNNING_MINUTES} minutes'`,
      )
      .execute();
  }

  /**
   * 生成错误明细 CSV。
   *
   * 原始数据会剔除密码类字段，避免错误文件二次泄露初始密码。
   *
   * @param errors 导入错误明细
   */
  private buildErrorCsv(
    errors: NonNullable<ImportTaskResult['errors']>,
  ): string {
    const header = ['行号', '账号', '错误原因', '原始数据'];
    const rows = errors.slice(0, MAX_ERROR_ROWS).map((item) => {
      const safe = this.safeData(item.data);
      return [
        String(item.row),
        item.username ?? safe['登录账号'] ?? '',
        item.message,
        JSON.stringify(safe),
      ]
        .map((value) => this.csvCell(value))
        .join(',');
    });
    return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`;
  }

  /**
   * CSV 单元格转义。
   *
   * @param value 单元格文本
   */
  private csvCell(value: string): string {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }

  /** 任务文件过期时间 */
  private expiresAt(): Date {
    return new Date(Date.now() + TRANSFER_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  }

  /** 构造任务载荷 */
  private payload(
    operator: AuthUser,
    query?: Record<string, unknown>,
    ip?: string,
  ): TransferTaskPayload {
    return query ? { ip, operator, query } : { ip, operator };
  }

  /**
   * 根据成功/失败条数判定状态。
   *
   * @param success 成功条数
   * @param failed 失败条数
   */
  private resolveStatus(success: number, failed: number): TransferStatus {
    if (failed === 0) return 'success';
    return success > 0 ? 'partial' : 'failed';
  }

  /**
   * 剔除密码字段后的原始数据。
   *
   * @param data 原始行数据
   */
  private safeData(data?: Record<string, string>): Record<string, string> {
    if (!data) return {};
    return Object.fromEntries(
      Object.entries(data).filter(([key]) => !/密码|password/i.test(key)),
    );
  }

  /** 删除文件，不存在或失败时忽略 */
  private async safeUnlink(path: null | string) {
    if (!path) return;
    try {
      await unlink(path);
    } catch {
      // 文件不存在或已清理，不影响任务状态
    }
  }

  /**
   * 把实体转换为列表项。
   *
   * @param task 任务实体
   */
  private toItem(task: TransferTaskEntity): TransferTaskItem {
    return {
      createTime: formatDateTime(task.createTime),
      failed: task.failed,
      fileName: task.fileName,
      hasErrorFile: Boolean(task.errorFile),
      hasFile: Boolean(task.filePath),
      id: task.id,
      kind: task.kind,
      message: task.message,
      module: task.module,
      operatorName: task.operatorName,
      retryCount: task.retryCount,
      status: task.status,
      success: task.success,
      total: task.total,
    };
  }
}
