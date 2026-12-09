import type {
  DashboardMine as DashboardMineContract,
  DashboardOverview as DashboardOverviewContract,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemDashboardApi {
  export type Mine = DashboardMineContract;
  export type Overview = DashboardOverviewContract;
}

/**
 * 获取系统运营概况
 */
async function getDashboardOverview() {
  return requestClient.get<SystemDashboardApi.Overview>(
    '/system/dashboard/overview',
  );
}

/**
 * 获取我的工作台数据
 */
async function getDashboardMine() {
  return requestClient.get<SystemDashboardApi.Mine>('/system/dashboard/mine');
}

export { getDashboardMine, getDashboardOverview };
