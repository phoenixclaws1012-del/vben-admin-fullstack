import type { CsvCell } from '../csv/csv-core';
import type { TransferTaskEntity } from './entities/transfer-task.entity';

import { readFile, writeFile } from 'node:fs/promises';

import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { countCsvRows } from '../csv/csv-core';
import { openCsvStream, serializeCsvAsync } from '../csv/csv-engine';
import { DictService } from '../dict/dict.service';
import { JobLockService } from '../job/job-lock.service';
import { LogService } from '../log/log.service';
import { LoginLogService } from '../log/login-log.service';
import { UsersExportService } from '../users/users-export.service';
import { UsersImportService } from '../users/users-import.service';
import { TransferService } from './transfer.service';

/** 轮询间隔：3 秒 */
const POLL_INTERVAL_MS = 3000;

/** 过期文件清理间隔：1 小时 */
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * 导入导出任务 worker。
 *
 * 单进程内串行处理，多个 API 实例通过 Redis 锁选主；抢到锁的实例
 * 一次只认领一个任务，避免导出大文件时把内存和 CPU 打满。
 */
@Injectable()
export class TransferWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private busy = false;

  private lastCleanup = 0;

  private readonly logger = new Logger(TransferWorkerService.name);

  /** 正在执行的一轮调度，关闭时用它等在途任务收尾 */
  private runningTick: null | Promise<void> = null;

  private shuttingDown = false;

  private timer?: NodeJS.Timeout;

  constructor(
    private readonly transfers: TransferService,
    private readonly locks: JobLockService,
    private readonly userExports: UsersExportService,
    private readonly userImports: UsersImportService,
    private readonly logs: LogService,
    private readonly loginLogs: LoginLogService,
    private readonly dict: DictService,
  ) {}

  /** 应用启动后开始轮询 */
  onApplicationBootstrap() {
    this.timer = setInterval(() => {
      void this.tick();
    }, POLL_INTERVAL_MS);
    this.timer.unref();
    void this.tick();
  }

  /** 应用关闭时停止轮询，并等在途调度收尾 */
  async onModuleDestroy() {
    this.shuttingDown = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    // 应用关闭时数据库 / Redis 连接会随各自模块的 destroy 一起断开：若此时还有一轮
    // 调度在跑，它会落在那条已关闭的连接上。先等它结束，关闭期间的失败按预期处理，
    // 不再记为 error（否则优雅停机会打出一条误导性的调度失败日志）。
    await this.runningTick?.catch(() => {});
  }

  /** 一轮调度：抢主锁、恢复僵死任务、认领并处理一个任务 */
  tick(): Promise<void> {
    if (this.shuttingDown) return Promise.resolve();
    const running = this.runTick();
    if (!this.runningTick) {
      this.runningTick = running;
    }
    const settle = () => {
      if (this.runningTick === running) this.runningTick = null;
    };
    // 用 then 的两个回调收尾，避免 finally 派生出一个可能无人接管的新 Promise
    void running.then(settle, settle);
    return running;
  }

  /**
   * 按批产出导出数据，第一批带表头。
   *
   * 数据库查询仍在主线程，每批 500 行；字符串序列化与写文件在 worker 完成，
   * 避免一次性把整表拼成字符串占满堆内存。
   *
   * @param task 导出任务
   */
  private async *exportBatches(
    task: TransferTaskEntity,
  ): AsyncGenerator<CsvCell[][]> {
    const operator = task.payload?.operator;
    if (!operator) throw new Error('任务缺少操作人快照');
    const query = task.payload?.query ?? {};
    switch (task.module) {
      case 'dict': {
        yield* this.dict.exportBatches();
        return;
      }
      case 'loginLog': {
        yield* this.loginLogs.exportBatches(query, operator, task.payload?.ip);
        return;
      }
      case 'operationLog': {
        yield* this.logs.exportBatches(query, operator, task.payload?.ip);
        return;
      }
      case 'user': {
        yield* this.userExports.exportBatches(query, operator);
        return;
      }
      default: {
        throw new Error('不支持的导出模块');
      }
    }
  }

  /**
   * 执行单个任务。
   *
   * 失败不向外抛，统一落到任务记录里，避免影响下一轮调度。
   *
   * @param task 已认领任务
   */
  private async process(task: TransferTaskEntity) {
    try {
      const operator = task.payload?.operator;
      if (!operator) throw new Error('任务缺少操作人快照');
      if (task.kind === 'export') {
        const filePath = await this.transfers.exportFilePath(task.id);
        try {
          const total = await this.writeExportFile(task, filePath);
          await this.transfers.finishExportFile(task.id, filePath, total);
        } catch (error) {
          this.logger.warn(
            `任务 ${task.id} 流式导出失败，回退整表写入：${error instanceof Error ? error.message : String(error)}`,
          );
          const content = await this.renderExport(task);
          await writeFile(filePath, content, 'utf8');
          await this.transfers.finishExportFile(
            task.id,
            filePath,
            countCsvRows(content),
          );
        }
        return;
      }
      if (!task.filePath) throw new Error('导入临时文件不存在');
      // CSV 走流式读取，超限时只读到第 201/501 行即停止；XLSX 仍需整份交给解析库
      const isCsv = task.fileName.toLowerCase().endsWith('.csv');
      if (task.module === 'user') {
        const result = isCsv
          ? await this.userImports.importCsvFile(task.filePath, operator)
          : await this.userImports.importFile(
              await readFile(task.filePath),
              task.fileName,
              operator,
            );
        await this.transfers.finishImport(task.id, result);
        return;
      }
      if (task.module === 'dict') {
        const result = isCsv
          ? await this.dict.importCsvFile(task.filePath)
          : await this.dict.importFile(
              await readFile(task.filePath),
              task.fileName,
            );
        await this.transfers.finishImport(task.id, result);
        return;
      }
      throw new Error(`模块 ${task.module} 不支持导入`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`任务 ${task.id} 执行失败：${message}`);
      await this.transfers.failTask(task.id, message);
    }
  }

  /**
   * 线程写文件失败时的兜底：全量拼好再落盘。
   *
   * @param task 导出任务
   */
  private async renderExport(task: TransferTaskEntity) {
    const rows: CsvCell[][] = [];
    for await (const batch of this.exportBatches(task)) {
      rows.push(...batch);
    }
    return serializeCsvAsync(rows);
  }

  /** 执行一轮调度的实际内容 */
  private async runTick() {
    if (this.busy) return;
    const lock = await this.locks.acquire('transfer', 'worker');
    if (!lock) return;
    this.busy = true;
    const stopRenewal = this.locks.startRenewal(lock);
    let releaseError: unknown;
    try {
      await this.transfers.recoverStale();
      const task = await this.transfers.claimNext(this.locks.workerId);
      if (task) await this.process(task);
      if (Date.now() - this.lastCleanup > CLEANUP_INTERVAL_MS) {
        this.lastCleanup = Date.now();
        await this.transfers.cleanupExpired();
      }
    } catch (error) {
      if (!this.shuttingDown) {
        this.logger.error(
          `导入导出调度失败：${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } finally {
      stopRenewal();
      try {
        await this.locks.release(lock);
      } catch (error) {
        // 不在 finally 里直接抛（no-unsafe-finally）：先记下，出块后再按语义处理
        releaseError = error;
      }
      this.busy = false;
    }
    // 释放锁失败时仍按原语义抛给调用方；关闭期连接已断，按预期忽略
    if (releaseError && !this.shuttingDown) throw releaseError;
  }

  /**
   * 流式写出导出文件。
   *
   * @param task 导出任务
   * @param filePath 结果文件路径
   */
  private async writeExportFile(task: TransferTaskEntity, filePath: string) {
    const stream = await openCsvStream(filePath);
    try {
      for await (const batch of this.exportBatches(task)) {
        await stream.write(batch);
      }
      const totalRows = await stream.close();
      return Math.max(0, totalRows - 1);
    } catch (error) {
      await stream.abort();
      throw error;
    }
  }
}
