import type {
  ImportTaskResult,
  TransferErrorPage,
  TransferErrorRow,
  TransferModule,
  TransferStatus,
  TransferTaskItem,
  TransferTaskListResult,
} from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';
import type { TransferTaskPayload } from './transfer.types';

import { randomUUID } from 'node:crypto';
import { access, unlink, writeFile } from 'node:fs/promises';

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt } from '../../common/query.util';
import { decryptSecret, encryptSecret } from '../config/config-crypto.util';
import {
  CSV_MAX_LINE_BYTES,
  findOversizedLine,
  serializeCsv,
} from '../csv/csv-core';
import { TransferTaskListQueryDto } from './dto/transfer-task-list-query.dto';
import { TransferTaskEntity } from './entities/transfer-task.entity';
import {
  ensureTransferStorage,
  TRANSFER_RETENTION_DAYS,
  TRANSFER_UPLOAD_SUFFIX,
  transferFilePath,
} from './transfer-storage.util';

/** 列表最多返回条数 */
const MAX_PAGE_SIZE = 200;

/** 失败明细分页最多返回条数 */
const MAX_ERROR_PAGE_SIZE = 100;

/** 导入失败明细的留存结构 */
interface ImportErrorPayload {
  /** 原文件表头 */
  header: string[];
  /** 失败行 */
  rows: TransferErrorRow[];
}

/** 各模块失败行重导时使用的表头，与导入模板保持一致 */
const IMPORT_HEADERS: Record<'dict' | 'user', string[]> = {
  dict: [
    '字典编码',
    '字典名称',
    '字典标签',
    '字典键值',
    '颜色',
    '排序',
    '状态',
    '类型备注',
    '数据备注',
  ],
  user: [
    '登录账号',
    '姓名',
    '初始密码',
    '部门名称',
    '角色编码',
    '性别',
    '状态',
    '备注',
  ],
};

/** 导出任务最多自动重试次数 */
const MAX_EXPORT_RETRIES = 2;

/** 导入文件最大字节数，与上传拦截器保持一致 */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

/** 运行中任务超过该时长视为僵死，重新排队 */
const STALE_RUNNING_MINUTES = 10;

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
      await this.tasks.update(row.id, {
        errorFile: null,
        errorPayload: null,
        filePath: null,
      });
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
    this.assertImportSize(input.buffer);
    this.assertCsvLineLength(input.buffer, input.fileName);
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
   * 分页读取失败明细，返回脱敏后的行。
   *
   * @param id 任务 ID
   * @param page 页码
   * @param pageSize 每页条数
   */
  async errorDetail(
    id: string,
    page = 1,
    pageSize = 20,
  ): Promise<TransferErrorPage> {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    if (!task.errorPayload) {
      throw new NotFoundException('该任务没有可预览的失败明细');
    }
    const { rows } = this.readErrorPayload(task);
    const current = Math.max(1, firstInt(page, 1));
    const size = Math.min(
      MAX_ERROR_PAGE_SIZE,
      Math.max(1, firstInt(pageSize, 20)),
    );
    const items = rows
      .slice((current - 1) * size, current * size)
      .map((item) => ({
        row: item.row,
        message: item.message,
        username: item.username,
        data: this.safeData(item.data),
      }));
    return { items, total: rows.length };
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
   * 导出文件路径。
   *
   * 目录不存在时自动创建，worker 直接往这个路径流式写入。
   *
   * @param id 任务 ID
   */
  async exportFilePath(id: string) {
    await ensureTransferStorage();
    return transferFilePath(id, '.csv');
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
   * 导出完成：文件已由 worker 流式写完，只回写统计。
   *
   * @param id 任务 ID
   * @param filePath 结果文件路径
   * @param total 数据行数（不含表头）
   */
  async finishExportFile(id: string, filePath: string, total: number) {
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
    const errors = result.errors ?? [];
    const errorFile = failed > 0 ? this.buildErrorCsv(errors) : null;
    const module = this.importModule(task);
    const errorPayload =
      failed > 0 && errors.length > 0
        ? encryptSecret(
            JSON.stringify({
              header: IMPORT_HEADERS[module],
              rows: errors,
            } satisfies ImportErrorPayload),
          )
        : null;
    await this.tasks.update(id, {
      errorFile,
      errorPayload,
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
   * 失败行重导：用留存明细重建 CSV 入队，成功行不会重复写入。
   *
   * @param id 原任务 ID
   * @param operator 当前操作人
   */
  async retryFailed(
    id: string,
    operator: AuthUser,
  ): Promise<{ status: 'pending'; taskId: string }> {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    if (task.kind !== 'import') {
      throw new BadRequestException('只有导入任务支持重试失败行');
    }
    if (!task.errorPayload) {
      throw new BadRequestException(
        '该任务没有可重试的失败明细，请重新导入原文件',
      );
    }
    const { header, rows } = this.readErrorPayload(task);
    if (rows.length === 0) {
      throw new BadRequestException('失败明细为空，无需重试');
    }
    const columns =
      header.length > 0 ? header : IMPORT_HEADERS[this.importModule(task)];
    const buffer = Buffer.from(
      serializeCsv([
        columns,
        ...rows.map((item) =>
          columns.map((name) => String(item.data?.[name] ?? '')),
        ),
      ]),
      'utf8',
    );
    return this.enqueueImport({
      buffer,
      fileName: this.retryFileName(task.fileName),
      module: task.module,
      operator,
    });
  }

  /** 入队前校验 CSV 单行长度，超长文件不进队列 */
  private assertCsvLineLength(buffer: Buffer, fileName: string) {
    if (!fileName.toLowerCase().endsWith('.csv')) return;
    const oversized = findOversizedLine(buffer);
    if (!oversized) return;
    const kb = Math.ceil(oversized.bytes / 1024);
    throw new BadRequestException(
      `第 ${oversized.line} 行约 ${kb} KB，超过单行 ${CSV_MAX_LINE_BYTES / 1024} KB 限制，请精简单元格内容后重试`,
    );
  }

  /** 入队前校验文件体积，防止绕过上传拦截器直接调用服务 */
  private assertImportSize(buffer: Buffer) {
    if (buffer.byteLength <= MAX_IMPORT_BYTES) return;
    throw new BadRequestException('导入文件不能超过 5 MB，请拆分后重试');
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
    const rows = errors.map((item) => {
      const safe = this.safeData(item.data);
      return [
        String(item.row),
        item.username ?? safe['登录账号'] ?? '',
        item.message,
        JSON.stringify(safe),
      ];
    });
    return serializeCsv([header, ...rows]);
  }

  /** 任务文件过期时间 */
  private expiresAt(): Date {
    return new Date(Date.now() + TRANSFER_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  }

  /**
   * 解析并校验任务可导入模块。
   *
   * @param task 任务实体
   */
  private importModule(task: TransferTaskEntity): 'dict' | 'user' {
    if (task.module === 'user' || task.module === 'dict') return task.module;
    throw new BadRequestException(`模块 ${task.module} 不支持导入`);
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
   * 解密失败明细。
   *
   * @param task 任务实体
   */
  private readErrorPayload(task: TransferTaskEntity): ImportErrorPayload {
    try {
      const parsed = JSON.parse(
        decryptSecret(task.errorPayload),
      ) as ImportErrorPayload;
      return { header: parsed.header ?? [], rows: parsed.rows ?? [] };
    } catch {
      throw new BadRequestException(
        '失败明细已无法解密（密钥可能已轮换），请重新导入原文件',
      );
    }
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
   * 失败行重导的文件名。
   *
   * @param fileName 原文件名
   */
  private retryFileName(fileName: string): string {
    return `${fileName.replace(/\.[^.]+$/, '')}-retry.csv`.slice(0, 255);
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
      canRetry: Boolean(task.errorPayload),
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
