import type { Worker } from 'node:worker_threads';

import type { CsvCell } from './csv-core';
import type { CsvWorkerOp, CsvWorkerReply } from './csv-worker';

import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Worker as ThreadWorker } from 'node:worker_threads';

import { Logger } from '@nestjs/common';

import { countCsvRows, parseCsvText, serializeCsv } from './csv-core';

/** 线程数上限，2C2G 机器按 2 条线程足够 */
const MAX_POOL_SIZE = 4;

/** 默认线程数，留一个核给事件循环 */
const DEFAULT_POOL_SIZE = 2;

/** 单个任务超时时间 */
const TASK_TIMEOUT_MS = 60_000;

const logger = new Logger('CsvWorker');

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
  private readonly queue: CsvJob[] = [];

  private sequence = 0;

  private readonly slots: CsvSlot[] = [];

  constructor(
    private readonly size: number,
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

  /** 绑定任务并启动超时计时 */
  private assign(slot: CsvSlot, job: CsvJob) {
    slot.job = job;
    job.timer = setTimeout(() => {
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
      job.resolve(reply.result);
    } else {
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

/** 关闭线程池，供优雅退出使用 */
export async function closeCsvWorkers() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.close();
}
