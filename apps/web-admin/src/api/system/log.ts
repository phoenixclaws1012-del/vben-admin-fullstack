import type {
  LogListQuery as LogListQueryContract,
  OperationLog as OperationLogContract,
  PageResult,
  TransferEnqueueResult,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemLogApi {
  export type LogListQuery = LogListQueryContract;
  export type OperationLog = OperationLogContract;
  export interface LoginLog {
    browser: null | string;
    id: string;
    ip: null | string;
    /** IP 归属地 */
    ipLocation?: string;
    loginTime: string;
    message: null | string;
    name: null | string;
    os: null | string;
    status: number;
    userAgent: null | string;
    userId: null | string;
    username: null | string;
  }
  export interface LoginLogListQuery {
    endTime?: string;
    ip?: string;
    page?: number;
    pageSize?: number;
    startTime?: string;
    status?: string;
    username?: string;
  }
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
 * 获取归档日志列表
 */
async function getArchiveLogs(params: SystemLogApi.LogListQuery) {
  return requestClient.get<PageResult<SystemLogApi.OperationLog>>(
    '/system/log/archive',
    { params },
  );
}

/**
 * 清空全部操作日志
 */
async function clearLogs() {
  return requestClient.delete<{ deleted: number }>('/system/log/clear');
}

/**
 * 获取登录日志列表
 */
async function getLoginLogs(params: SystemLogApi.LoginLogListQuery) {
  return requestClient.get<PageResult<SystemLogApi.LoginLog>>(
    '/system/log/login',
    { params },
  );
}

/**
 * 清空登录日志
 */
async function clearLoginLogs() {
  return requestClient.delete<{ deleted: number }>('/system/log/login/clear');
}

/**
 * 按当前筛选条件导出操作日志 CSV
 */
async function exportLogs(params: SystemLogApi.LogListQuery) {
  return requestClient.get<TransferEnqueueResult>('/system/log/export', {
    params,
  });
}

/**
 * 按当前筛选条件导出登录日志 CSV
 */
async function exportLoginLogs(params: SystemLogApi.LoginLogListQuery) {
  return requestClient.get<TransferEnqueueResult>('/system/log/login/export', {
    params,
  });
}

export {
  clearLoginLogs,
  clearLogs,
  exportLoginLogs,
  exportLogs,
  getArchiveLogs,
  getLoginLogs,
  getLogList,
};
