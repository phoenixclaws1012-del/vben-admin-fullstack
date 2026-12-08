import type {
  TransferTaskItem as TransferTaskItemContract,
  TransferTaskListQuery as TransferTaskListQueryContract,
  TransferTaskListResult as TransferTaskListResultContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemTransferApi {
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
 * 下载导入错误文件
 *
 * @param id 任务 ID
 */
async function downloadTransferError(id: string) {
  return requestClient.download(`/system/transfer/${id}/error-file`);
}

export { downloadTransferError, getTransferList };
