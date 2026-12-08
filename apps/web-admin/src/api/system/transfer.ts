import type {
  TransferEnqueueResult as TransferEnqueueResultContract,
  TransferErrorPage as TransferErrorPageContract,
  TransferTaskItem as TransferTaskItemContract,
  TransferTaskListQuery as TransferTaskListQueryContract,
  TransferTaskListResult as TransferTaskListResultContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemTransferApi {
  export type TransferEnqueueResult = TransferEnqueueResultContract;
  export type TransferErrorPage = TransferErrorPageContract;
  export type TransferTaskItem = TransferTaskItemContract;
  export type TransferTaskListQuery = TransferTaskListQueryContract;
  export type TransferTaskListResult = TransferTaskListResultContract;
}

/**
 * 导入导出任务列表
 *
 * @param params 查询参数
 */
async function getTransferList(
  params: Recordable<any> | SystemTransferApi.TransferTaskListQuery,
) {
  return requestClient.get<SystemTransferApi.TransferTaskListResult>(
    '/system/transfer/list',
    { params },
  );
}

/**
 * 查询任务详情，供导入弹窗轮询
 *
 * @param id 任务 ID
 */
async function getTransferTask(id: string) {
  return requestClient.get<SystemTransferApi.TransferTaskItem>(
    `/system/transfer/detail/${id}`,
  );
}

/**
 * 下载导出结果文件
 *
 * @param id 任务 ID
 */
async function downloadTransferFile(id: string) {
  return requestClient.download(`/system/transfer/${id}/download`);
}

/**
 * 下载导入错误文件
 *
 * @param id 任务 ID
 */
async function downloadTransferError(id: string) {
  return requestClient.download(`/system/transfer/${id}/error-file`);
}

/**
 * 分页查询失败明细
 *
 * @param id 任务 ID
 * @param params 分页参数
 */
async function getTransferErrors(
  id: string,
  params: { page?: number; pageSize?: number } = {},
) {
  return requestClient.get<SystemTransferApi.TransferErrorPage>(
    `/system/transfer/${id}/errors`,
    { params },
  );
}

/**
 * 重试失败行，只重新入队失败行
 *
 * @param id 任务 ID
 */
async function retryTransferFailed(id: string) {
  return requestClient.post<SystemTransferApi.TransferEnqueueResult>(
    `/system/transfer/${id}/retry-failed`,
  );
}

/** 轮询任务直到成功、部分成功或失败 */
async function waitTransferTask(
  id: string,
): Promise<SystemTransferApi.TransferTaskItem> {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const task = await getTransferTask(id);
    if (['failed', 'partial', 'success'].includes(task.status)) return task;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error('导入任务处理超时，请到导入导出中心查看结果');
}

export {
  downloadTransferError,
  downloadTransferFile,
  getTransferErrors,
  getTransferList,
  getTransferTask,
  retryTransferFailed,
  waitTransferTask,
};
