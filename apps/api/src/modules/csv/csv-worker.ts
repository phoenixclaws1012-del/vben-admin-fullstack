import type { CsvCell } from './csv-core';

import { parentPort } from 'node:worker_threads';

import { countCsvRows, parseCsvText, serializeCsv } from './csv-core';

/** 主线程下发的任务类型 */
export type CsvWorkerOp = 'count' | 'parse' | 'serialize';

/** 主线程下发的任务消息 */
export interface CsvWorkerTask {
  id: number;
  op: CsvWorkerOp;
  payload: unknown;
}

/** 线程回传的消息 */
export interface CsvWorkerReply {
  error?: string;
  id: number;
  ok: boolean;
  result?: unknown;
}

/** 取出文本载荷，类型不符时按空串处理 */
function toText(payload: unknown): string {
  return typeof payload === 'string' ? payload : '';
}

/** 取出二维数组载荷，类型不符时按空表处理 */
function toRows(payload: unknown): CsvCell[][] {
  return Array.isArray(payload) ? (payload as CsvCell[][]) : [];
}

/**
 * 执行一次 CSV 计算。
 *
 * 只处理纯文本，不碰数据库和文件，便于在线程里独立运行。
 *
 * @param task 任务消息
 */
function runTask(task: CsvWorkerTask): unknown {
  switch (task.op) {
    case 'count': {
      return countCsvRows(toText(task.payload));
    }
    case 'parse': {
      return parseCsvText(toText(task.payload));
    }
    case 'serialize': {
      return serializeCsv(toRows(task.payload));
    }
    default: {
      throw new Error(`未知的 CSV 任务：${String(task.op)}`);
    }
  }
}

const port = parentPort;
if (!port) throw new Error('CSV worker 必须运行在 worker 线程中');

port.on('message', (task: CsvWorkerTask) => {
  const reply: CsvWorkerReply = { id: task.id, ok: true };
  try {
    reply.result = runTask(task);
  } catch (error) {
    reply.ok = false;
    reply.error = error instanceof Error ? error.message : String(error);
  }
  port.postMessage(reply);
});
