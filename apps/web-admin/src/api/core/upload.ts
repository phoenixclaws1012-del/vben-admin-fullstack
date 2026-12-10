import type { FileBizType, UploadFileResult } from '@vben/contracts';

import { requestClient } from '#/api/request';

interface UploadFileParams {
  /** 业务类型，公告正文图片用 notice */
  bizType?: FileBizType;
  file: File;
  onError?: (error: Error) => void;
  onProgress?: (progress: { percent: number }) => void;
  onSuccess?: (data: UploadFileResult, file: File) => void;
}

/**
 * 上传单个文件到系统文件表。
 *
 * 走 `POST /api/system/file/upload`，返回 `sys_file` 元信息；
 * 调用方取 `url`（形如 `/uploads/2026/12/xxx.png`）即可。
 *
 * @param params 上传参数
 */
export async function upload_file({
  bizType = 'common',
  file,
  onError,
  onProgress,
  onSuccess,
}: UploadFileParams) {
  try {
    onProgress?.({ percent: 0 });

    const data = await requestClient.upload<UploadFileResult>(
      '/system/file/upload',
      { bizType, file },
    );

    onProgress?.({ percent: 100 });
    onSuccess?.(data, file);
    return data;
  } catch (error) {
    const normalized =
      error instanceof Error ? error : new Error(String(error));
    onError?.(normalized);
    throw normalized;
  }
}
