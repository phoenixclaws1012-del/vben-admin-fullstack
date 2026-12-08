import type { ServerMonitor as ServerMonitorContract } from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemMonitorApi {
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

export { getServerMonitor };
