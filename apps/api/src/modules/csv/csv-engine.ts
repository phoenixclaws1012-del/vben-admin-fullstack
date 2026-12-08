import type { Worker } from 'node:worker_threads';

import type { CsvCell } from './csv-core';
import type { CsvWorkerOp, CsvWorkerReply } from './csv-worker';

import { existsSync } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import { Worker as ThreadWorker } from 'node:worker_threads';

import { Logger } from '@nestjs/common';

import {
  countCsvRows,
  CSV_BOM,
  CsvRowParser,
  parseCsvText,
  serializeCsv,
} from './csv-core';

/** 线程数上限，2C2G 机器按 2 条线程足够 */
const MAX_POOL_SIZE = 4;

/** 默认线程数，留一个核给事件循环 */
const DEFAULT_POOL_SIZE = 2;

/** 单个任务超时时间 */
const TASK_TIMEOUT_MS = 60_000;

const logger = new Logger('CsvWorker');

/** 线程池运行指标 */
export interface CsvWorkerStats {
  /** 是否有可用线程池 */
  enabled: boolean;
  /** 配置的线程数 */
  poolSize: number;
  /** 正在执行的线程数 */
  active: number;
  /** 空闲线程数 */
  idle: number;
  /** 排队中的任务数 */
  queued: number;
  /** 已成功完成的任务数 */
  completed: number;
  /** 失败任务数（含线程崩溃） */
  failed: number;
  /** 超时任务数 */
  timedOut: number;
  /** 回退主线程的次数 */
  fallback: number;
}

/** 线程槽位：一个线程同时只跑一个任务 */
interface CsvSlot {
  job: CsvJob | null;
  worker: Worker;
}

/** 排队中的计算任务 */
interface CsvJob {
  id: number;
  op: CsvWorkerOp;
  payload: unknown;
  reject: (error: Error) => void;
  resolve: (value: unknown) => void;
  timer?: NodeJS.Timeout;
}

/**
 * CSV 计算线程池。
 *
 * 只跑纯文本计算，按空闲槽位派发任务；线程异常或超时会销毁槽位，
 * 由调用方回退到主线程计算，保证功能不因线程问题失效。
 */
class CsvPool {
  /** 成功完成的任务数 */
  completed = 0;

  /** 失败任务数 */
  failed = 0;

  /** 回退主线程次数 */
  fallback = 0;

  /** 超时任务数 */
  timedOut = 0;

  private readonly queue: CsvJob[] = [];

  private sequence = 0;

  private readonly slots: CsvSlot[] = [];

  constructor(
    readonly size: number,
    private readonly workerPath: string,
    private readonly timeoutMs = TASK_TIMEOUT_MS,
  ) {}

  /** 销毁全部线程 */
  async close() {
    for (const slot of [...this.slots]) {
      this.dropSlot(slot);
    }
    this.queue.length = 0;
  }

  /** 提交一个计算任务 */
  execute(op: CsvWorkerOp, payload: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      this.sequence += 1;
      this.queue.push({
        id: this.sequence,
        op,
        payload,
        reject,
        resolve,
      });
      this.dispatch();
    });
  }

  /** 当前指标 */
  stats(): CsvWorkerStats {
    const active = this.slots.filter((slot) => slot.job !== null).length;
    return {
      active,
      completed: this.completed,
      enabled: true,
      failed: this.failed,
      fallback: this.fallback,
      // 线程按需创建，空闲数按“配置容量 - 执行中 - 排队”算，避免刚启动时显示 0/0
      idle: Math.max(0, this.size - active - this.queue.length),
      poolSize: this.size,
      queued: this.queue.length,
      timedOut: this.timedOut,
    };
  }

  /** 绑定任务并启动超时计时 */
  private assign(slot: CsvSlot, job: CsvJob) {
    slot.job = job;
    job.timer = setTimeout(() => {
      this.timedOut += 1;
      this.handleFailure(
        slot,
        new Error(`CSV 线程执行超时（${this.timeoutMs}ms）`),
      );
    }, this.timeoutMs);
    job.timer.unref();
    // worker_threads 的 postMessage 没有 targetOrigin，这是浏览器规则误报
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    slot.worker.postMessage({ id: job.id, op: job.op, payload: job.payload });
  }

  /** 清空槽位上的任务，保留线程 */
  private clearJob(slot: CsvSlot) {
    const job = slot.job;
    if (job?.timer) clearTimeout(job.timer);
    slot.job = null;
  }

  /** 新建一个计算线程 */
  private createSlot(): CsvSlot | null {
    let worker: Worker;
    try {
      worker = new ThreadWorker(this.workerPath);
    } catch (error) {
      logger.error(
        `CSV 线程创建失败：${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
    worker.unref();
    const slot: CsvSlot = { job: null, worker };
    worker.on('message', (reply: CsvWorkerReply) => {
      this.handleReply(slot, reply);
    });
    worker.on('error', (error: Error) => {
      this.handleFailure(slot, error);
    });
    worker.on('exit', (code: number) => {
      if (code === 0) return;
      this.handleFailure(slot, new Error(`CSV 线程退出，code=${code}`));
    });
    this.slots.push(slot);
    return slot;
  }

  /** 把任务派发到空闲线程，没有空闲线程时排队 */
  private dispatch() {
    while (this.queue.length > 0) {
      const slot = this.pickSlot();
      if (!slot) return;
      const job = this.queue.shift();
      if (!job) return;
      this.assign(slot, job);
    }
  }

  /** 丢弃槽位并终止线程 */
  private dropSlot(slot: CsvSlot) {
    if (slot.job?.timer) clearTimeout(slot.job.timer);
    slot.job = null;
    const index = this.slots.indexOf(slot);
    if (index !== -1) this.slots.splice(index, 1);
    void slot.worker.terminate();
  }

  /** 线程异常、超时或崩溃：销毁槽位并把当前任务标记失败 */
  private handleFailure(slot: CsvSlot, error: Error) {
    if (!this.slots.includes(slot)) return;
    const job = slot.job;
    this.failed += 1;
    this.dropSlot(slot);
    if (job) job.reject(error);
    this.dispatch();
  }

  /** 处理线程返回结果 */
  private handleReply(slot: CsvSlot, reply: CsvWorkerReply) {
    const job = slot.job;
    if (!job || job.id !== reply.id) return;
    this.clearJob(slot);
    if (reply.ok) {
      this.completed += 1;
      job.resolve(reply.result);
    } else {
      this.failed += 1;
      job.reject(new Error(reply.error ?? 'CSV 线程返回失败'));
    }
    this.dispatch();
  }

  /**
   * 取一个可用槽位，必要时新建线程。
   *
   * 返回 null 表示线程已满且都忙，任务继续排队。
   */
  private pickSlot(): CsvSlot | null {
    const idle = this.slots.find((slot) => slot.job === null);
    if (idle) return idle;
    if (this.slots.length >= this.size) return null;
    return this.createSlot();
  }
}

/** 线程池单例，未初始化时为 undefined */
let pool: CsvPool | null | undefined;

/** 解析线程数配置 */
function resolvePoolSize(): number {
  const raw = Number.parseInt(process.env.CSV_WORKER_POOL_SIZE ?? '', 10);
  if (Number.isFinite(raw) && raw > 0) return Math.min(raw, MAX_POOL_SIZE);
  return Math.min(DEFAULT_POOL_SIZE, Math.max(1, availableParallelism() - 1));
}

/**
 * 解析线程入口路径。
 *
 * 编译产物与 `dist/main.js` 同级放在 `modules/csv/` 下；可用
 * `CSV_WORKER_PATH` 覆盖，单测用 ts 直跑时找不到文件即回退主线程。
 */
function resolveWorkerPath(): null | string {
  const override = process.env.CSV_WORKER_PATH;
  if (override) return existsSync(override) ? override : null;
  const entry = process.argv[1];
  const base = entry ? dirname(resolve(entry)) : process.cwd();
  const candidate = join(base, 'modules', 'csv', 'csv-worker.js');
  return existsSync(candidate) ? candidate : null;
}

/**
 * 获取线程池。
 *
 * 编译产物里没有 worker 文件（例如单测直接用 ts 跑）、显式关闭或创建
 * 失败时返回 null，调用方回退主线程计算。
 */
function getPool(): CsvPool | null {
  if (pool !== undefined) return pool;
  if (process.env.CSV_WORKER_ENABLED === 'false') {
    pool = null;
    return pool;
  }
  const workerPath = resolveWorkerPath();
  if (!workerPath) {
    logger.log('未找到 CSV 线程入口，回退主线程计算');
    pool = null;
    return pool;
  }
  pool = new CsvPool(resolvePoolSize(), workerPath);
  return pool;
}

/** 统一入口：优先线程计算，失败回退主线程 */
async function run<T>(
  op: CsvWorkerOp,
  payload: unknown,
  inline: () => T,
): Promise<T> {
  const current = getPool();
  if (!current) return inline();
  try {
    const result = await current.execute(op, payload);
    return result as T;
  } catch (error) {
    current.fallback += 1;
    logger.warn(
      `CSV 线程计算失败，回退主线程：${error instanceof Error ? error.message : String(error)}`,
    );
    return inline();
  }
}

/**
 * 序列化 CSV（线程执行）。
 *
 * @param rows 行数据，首行由调用方决定是否为表头
 */
export function serializeCsvAsync(rows: CsvCell[][]): Promise<string> {
  return run('serialize', rows, () => serializeCsv(rows));
}

/**
 * 解析 CSV 文本（线程执行）。
 *
 * @param text CSV 文本
 */
export function parseCsvAsync(text: string): Promise<string[][]> {
  return run('parse', text, () => parseCsvText(text));
}

/**
 * 统计 CSV 数据行数（线程执行）。
 *
 * @param content CSV 文本
 */
export function countCsvRowsAsync(content: string): Promise<number> {
  return run('count', content, () => countCsvRows(content));
}

/** 顺序写 CSV 文件的句柄 */
export interface CsvFileStream {
  /** 放弃并删除半成品文件 */
  abort: () => Promise<void>;
  /** 关闭文件，返回写入的总行数（含表头） */
  close: () => Promise<number>;
  /** 追加一批行，返回累计行数 */
  write: (rows: CsvCell[][]) => Promise<number>;
}

/** 主线程内直接写文件的流，用于线程不可用时兜底 */
class InlineCsvStream implements CsvFileStream {
  private constructor(
    private readonly handle: Awaited<ReturnType<typeof open>>,
    private readonly path: string,
    private rows = 0,
  ) {}

  static async open(path: string): Promise<InlineCsvStream> {
    const handle = await open(path, 'w');
    await handle.write(CSV_BOM);
    return new InlineCsvStream(handle, path);
  }

  async abort() {
    try {
      await this.handle.close();
      await unlink(this.path);
    } catch {
      // 文件可能已删除，忽略
    }
  }

  async close() {
    await this.handle.close();
    return this.rows;
  }

  async write(rows: CsvCell[][]) {
    const text = serializeCsv(rows, { bom: false });
    if (text !== '') await this.handle.write(text);
    this.rows += rows.length;
    return this.rows;
  }
}

/** 线程内写文件的流 */
class WorkerCsvStream implements CsvFileStream {
  constructor(
    private readonly owner: CsvPool,
    private readonly token: string,
  ) {}

  async abort() {
    try {
      await this.owner.execute('streamAbort', this.token);
    } catch {
      // 线程可能已销毁，半成品由任务失败逻辑清理
    }
  }

  async close() {
    const result = (await this.owner.execute('streamClose', this.token)) as {
      rows: number;
    };
    return result.rows;
  }

  async write(rows: CsvCell[][]) {
    const result = (await this.owner.execute('streamWrite', {
      rows,
      token: this.token,
    })) as { rows: number };
    return result.rows;
  }
}

/**
 * 打开一个 CSV 文件流。
 *
 * 优先在线程里写入；线程不可用或打开失败时退回主线程直接写。
 *
 * @param path 目标文件路径
 */
export async function openCsvStream(path: string): Promise<CsvFileStream> {
  const current = getPool();
  if (current) {
    try {
      const { token } = (await current.execute('streamOpen', {
        path,
      })) as { token: string };
      return new WorkerCsvStream(current, token);
    } catch (error) {
      current.fallback += 1;
      logger.warn(
        `CSV 线程打开文件失败，回退主线程：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return InlineCsvStream.open(path);
}

/** 读取 CSV 文件时每次读取的字节数 */
const READ_CHUNK_BYTES = 64 * 1024;

/** 流式读取 CSV 的结果 */
export interface CsvFileRows {
  /** 解析出的行，含表头 */
  rows: string[][];
  /** 数据行超过上限时为 true，rows 已截断到上限 */
  truncated: boolean;
}

/**
 * 流式读取 CSV 文件。
 *
 * 按 64KB 分块解码与解析，达到 `maxRows` 行后立即停止，不再读剩余
 * 文件，避免超大文件整份进内存。UTF-8 多字节字符跨块由流式解码器处理。
 *
 * @param path 文件路径
 * @param options maxRows 最多保留的行数（含表头）
 */
export async function readCsvRows(
  path: string,
  options: { maxRows: number },
): Promise<CsvFileRows> {
  const maxRows = Math.max(1, options.maxRows);
  const handle = await open(path, 'r');
  const parser = new CsvRowParser();
  const decoder = new TextDecoder('utf-8');
  const buffer = Buffer.alloc(READ_CHUNK_BYTES);
  const rows: string[][] = [];
  let truncated = false;
  try {
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      const text = decoder.decode(buffer.subarray(0, bytesRead), {
        stream: true,
      });
      rows.push(...parser.push(text));
      if (rows.length > maxRows) {
        truncated = true;
        break;
      }
    }
    if (!truncated) {
      const tail = decoder.decode();
      if (tail !== '') rows.push(...parser.push(tail));
      rows.push(...parser.end());
    }
  } finally {
    await handle.close();
  }
  if (rows.length > maxRows) truncated = true;
  return { rows: rows.slice(0, maxRows), truncated };
}

/** 读取线程池指标，供服务监控展示 */
export function getCsvWorkerStats(): CsvWorkerStats {
  const current = getPool();
  if (!current) {
    return {
      active: 0,
      completed: 0,
      enabled: false,
      failed: 0,
      fallback: 0,
      idle: 0,
      poolSize: 0,
      queued: 0,
      timedOut: 0,
    };
  }
  return current.stats();
}

/** 关闭线程池，供优雅退出使用 */
export async function closeCsvWorkers() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.close();
}
