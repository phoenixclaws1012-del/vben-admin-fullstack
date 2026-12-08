import type { FileHandle } from 'node:fs/promises';

import type { CsvCell } from './csv-core';

import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';

import { countCsvRows, CSV_BOM, parseCsvText, serializeCsv } from './csv-core';

/** 主线程下发的任务类型 */
export type CsvWorkerOp =
  | 'count'
  | 'parse'
  | 'serialize'
  | 'streamAbort'
  | 'streamClose'
  | 'streamOpen'
  | 'streamWrite';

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

/** 线程内打开的文件流 */
interface CsvFileStream {
  handle: FileHandle;
  path: string;
  rows: number;
}

/** 线程内按 token 管理的流，保证同一个导出文件顺序写入 */
const streams = new Map<string, CsvFileStream>();

/** 取出文本载荷，类型不符时按空串处理 */
function toText(payload: unknown): string {
  return typeof payload === 'string' ? payload : '';
}

/** 取出二维数组载荷，类型不符时按空表处理 */
function toRows(payload: unknown): CsvCell[][] {
  return Array.isArray(payload) ? (payload as CsvCell[][]) : [];
}

/** 读取流 token 与行数据 */
function toWritePayload(payload: unknown): {
  rows: CsvCell[][];
  token: string;
} {
  const value = (payload ?? {}) as { rows?: unknown; token?: unknown };
  const token = typeof value.token === 'string' ? value.token : '';
  return { rows: toRows(value.rows), token };
}

/** 打开一个流并写入 BOM */
async function openStream(payload: unknown): Promise<{ token: string }> {
  const { path } = (payload ?? {}) as { path?: unknown };
  if (typeof path !== 'string' || path === '') {
    throw new Error('缺少导出文件路径');
  }
  const handle = await open(path, 'w');
  await handle.write(CSV_BOM);
  const token = randomUUID();
  streams.set(token, { handle, path, rows: 0 });
  return { token };
}

/** 追加一批数据行，返回累计行数 */
async function writeStream(payload: unknown): Promise<{ rows: number }> {
  const { rows, token } = toWritePayload(payload);
  const current = streams.get(token);
  if (!current) throw new Error('导出文件流不存在或已关闭');
  const text = serializeCsv(rows, { bom: false });
  if (text !== '') await current.handle.write(text);
  current.rows += rows.length;
  return { rows: current.rows };
}

/** 关闭流，返回写入的总行数（含表头） */
async function closeStream(payload: unknown): Promise<{ rows: number }> {
  const token = typeof payload === 'string' ? payload : '';
  const current = streams.get(token);
  if (!current) throw new Error('导出文件流不存在或已关闭');
  streams.delete(token);
  await current.handle.close();
  return { rows: current.rows };
}

/** 放弃流并删除半成品文件 */
async function abortStream(payload: unknown): Promise<{ removed: boolean }> {
  const token = typeof payload === 'string' ? payload : '';
  const current = streams.get(token);
  if (!current) return { removed: false };
  streams.delete(token);
  try {
    await current.handle.close();
    await unlink(current.path);
    return { removed: true };
  } catch {
    return { removed: false };
  }
}

/**
 * 执行一次 CSV 计算。
 *
 * 只处理纯文本与文件句柄，不碰数据库和业务，便于在线程里独立运行。
 *
 * @param task 任务消息
 */
async function runTask(task: CsvWorkerTask): Promise<unknown> {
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
    case 'streamAbort': {
      return abortStream(task.payload);
    }
    case 'streamClose': {
      return closeStream(task.payload);
    }
    case 'streamOpen': {
      return openStream(task.payload);
    }
    case 'streamWrite': {
      return writeStream(task.payload);
    }
    default: {
      throw new Error(`未知的 CSV 任务：${String(task.op)}`);
    }
  }
}

const port = parentPort;
if (!port) throw new Error('CSV worker 必须运行在 worker 线程中');

port.on('message', (task: CsvWorkerTask) => {
  void runTask(task)
    .then((result) => {
      port.postMessage({ id: task.id, ok: true, result });
    })
    .catch((error: unknown) => {
      port.postMessage({
        error: error instanceof Error ? error.message : String(error),
        id: task.id,
        ok: false,
      });
    });
});
