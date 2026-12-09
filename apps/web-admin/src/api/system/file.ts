import type {
  FileBizType as FileBizTypeContract,
  SystemFile as SystemFileContract,
  UploadFileResult,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemFileApi {
  export type SystemFile = SystemFileContract;
  export type FileBizType = FileBizTypeContract;
}

/**
 * 获取文件分页列表
 * @param params 查询参数
 */
async function getFileList(params: Recordable<any>) {
  return requestClient.get<{
    items: SystemFileApi.SystemFile[];
    total: number;
  }>('/system/file/list', { params });
}

/**
 * 上传文件
 * @param file 文件对象
 * @param bizType 业务类型
 */
async function uploadSystemFile(
  file: File,
  bizType: SystemFileApi.FileBizType = 'common',
) {
  return requestClient.upload<UploadFileResult>('/system/file/upload', {
    bizType,
    file,
  });
}

/**
 * 删除文件
 * @param id 文件 ID
 */
async function deleteSystemFile(id: string) {
  return requestClient.delete(`/system/file/${id}`);
}

/**
 * 调整引用计数
 * @param id 文件 ID
 * @param delta +1 绑定、-1 解绑
 */
async function referenceSystemFile(id: string, delta: -1 | 1) {
  return requestClient.post<SystemFileApi.SystemFile>(
    `/system/file/${id}/reference`,
    { delta },
  );
}

/**
 * 清理临时文件
 * @param days 保留天数
 */
async function cleanupSystemFiles(days = 7) {
  return requestClient.post<{ count: number }>('/system/file/cleanup', {
    days,
  });
}

export {
  cleanupSystemFiles,
  deleteSystemFile,
  getFileList,
  referenceSystemFile,
  uploadSystemFile,
};
