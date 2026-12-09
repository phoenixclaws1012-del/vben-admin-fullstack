import type {
  MonitorSample as MonitorSampleContract,
  ServerMonitor as ServerMonitorContract,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemMonitorApi {
  export type MonitorSample = MonitorSampleContract;
  export type ServerMonitor = ServerMonitorContract;
}

/**
 * 获取服务监控快照
 */
async function getServerMonitor() {
  return requestClient.get<SystemMonitorApi.ServerMonitor>(
    '/system/monitor/server',
  );
}

/**
 * 获取最近监控采样历史
 */
async function getMonitorHistory() {
  return requestClient.get<SystemMonitorApi.MonitorSample[]>(
    '/system/monitor/history',
  );
}

export { getMonitorHistory, getServerMonitor };
