import type {
  ImportTaskResult,
  TransferModule,
  TransferStatus,
  TransferTaskItem,
  TransferTaskListResult,
} from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt } from '../../common/query.util';
import { TransferTaskListQueryDto } from './dto/transfer-task-list-query.dto';
import { TransferTaskEntity } from './transfer-task.entity';

/** 列表最多返回条数 */
const MAX_PAGE_SIZE = 200;

/** 错误明细最多写入文件的行数 */
const MAX_ERROR_ROWS = 100;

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
 * 导入导出任务记录服务。
 *
 * 只负责落审计记录与错误文件，不参与文件解析和业务写入。
 */
@Injectable()
export class TransferService {
  constructor(
    @InjectRepository(TransferTaskEntity)
    private readonly tasks: Repository<TransferTaskEntity>,
  ) {}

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

  /**
   * 记录一次导出，条数从生成的 CSV 中统计。
   *
   * @param input 导出上下文
   */
  async recordExport(input: {
    content: string;
    fileName: string;
    module: TransferModule;
    operator?: AuthUser;
  }): Promise<string> {
    const total = countCsvRows(input.content);
    const saved = await this.tasks.save(
      this.tasks.create({
        errorFile: null,
        failed: 0,
        fileName: input.fileName.slice(0, 255),
        kind: 'export',
        message: `导出 ${total} 条`,
        module: input.module,
        operatorId: input.operator?.id ?? null,
        operatorName: input.operator?.name ?? null,
        status: 'success',
        success: total,
        total,
      }),
    );
    return saved.id;
  }

  /**
   * 记录一次导入结果，失败时生成错误 CSV。
   *
   * @param input 导入上下文
   */
  async recordImport(input: {
    fileName: string;
    module: TransferModule;
    operator?: AuthUser;
    result: ImportTaskResult;
  }): Promise<string> {
    const { result } = input;
    const failed = result.failed ?? 0;
    const success = result.success ?? 0;
    const status = this.resolveStatus(success, failed);
    const errors = result.errors ?? [];
    const errorFile = failed > 0 ? this.buildErrorCsv(errors) : null;
    const saved = await this.tasks.save(
      this.tasks.create({
        errorFile,
        failed,
        fileName: input.fileName.slice(0, 255),
        kind: 'import',
        message: `成功 ${success} 条，失败 ${failed} 条`,
        module: input.module,
        operatorId: input.operator?.id ?? null,
        operatorName: input.operator?.name ?? null,
        status,
        success,
        total: result.total ?? success + failed,
      }),
    );
    return saved.id;
  }

  /**
   * 记录一次导入失败（文件格式错误等未产生明细的情况）。
   *
   * @param input 失败上下文
   */
  async recordImportFailure(input: {
    fileName: string;
    message: string;
    module: TransferModule;
    operator?: AuthUser;
  }): Promise<void> {
    await this.tasks.save(
      this.tasks.create({
        errorFile: null,
        failed: 0,
        fileName: input.fileName.slice(0, 255),
        kind: 'import',
        message: input.message.slice(0, 500),
        module: input.module,
        operatorId: input.operator?.id ?? null,
        operatorName: input.operator?.name ?? null,
        status: 'failed',
        success: 0,
        total: 0,
      }),
    );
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
      id: task.id,
      kind: task.kind,
      message: task.message,
      module: task.module,
      operatorName: task.operatorName,
      status: task.status,
      success: task.success,
      total: task.total,
    };
  }
}
