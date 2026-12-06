import type {
  LogListQuery as LogListQueryContract,
  OperationLog as OperationLogContract,
  PageResult,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemLogApi {
  export type LogListQuery = LogListQueryContract;
  export type OperationLog = OperationLogContract;
}

/**
 * 获取操作日志列表
 */
async function getLogList(params: SystemLogApi.LogListQuery) {
  return requestClient.get<PageResult<SystemLogApi.OperationLog>>(
    '/system/log/list',
    { params },
  );
}

/**
 * 清空全部操作日志
 */
async function clearLogs() {
  return requestClient.delete<{ deleted: number }>('/system/log/clear');
}

export { clearLogs, getLogList };
