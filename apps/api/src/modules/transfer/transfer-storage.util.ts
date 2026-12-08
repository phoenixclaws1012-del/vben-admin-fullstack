import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** 默认保留天数 */
export const TRANSFER_RETENTION_DAYS = 7;

/** 导入临时文件后缀 */
export const TRANSFER_UPLOAD_SUFFIX = '.upload';

/**
 * 导入导出文件目录。
 *
 * 默认落在 API 工作目录下的 `storage/transfer`；生产可用
 * `TRANSFER_STORAGE_DIR` 指向独立数据盘。
 */
export function transferStorageDir(): string {
  return resolve(
    process.env.TRANSFER_STORAGE_DIR ?? join(process.cwd(), 'storage/transfer'),
  );
}

/** 确保目录存在 */
export async function ensureTransferStorage() {
  await mkdir(transferStorageDir(), { recursive: true });
}

/**
 * 任务文件路径。
 *
 * @param taskId 任务 ID
 * @param suffix 文件后缀
 */
export function transferFilePath(taskId: string, suffix: string): string {
  return join(transferStorageDir(), `${taskId}${suffix}`);
}
