import type {
  OnlineListQuery as OnlineListQueryContract,
  OnlineListResult as OnlineListResultContract,
  OnlineSession as OnlineSessionContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemOnlineApi {
  export type OnlineSession = OnlineSessionContract;
  export type OnlineListQuery = OnlineListQueryContract;
  export type OnlineListResult = OnlineListResultContract;
}

/**
 * 获取在线用户列表
 *
 * @param params 查询参数
 */
async function getOnlineList(
  params: Recordable<any> | SystemOnlineApi.OnlineListQuery,
) {
  return requestClient.get<SystemOnlineApi.OnlineListResult>(
    '/system/online/list',
    { params },
  );
}

/**
 * 强制下线单个会话
 *
 * @param sid 会话 ID
 */
async function forceLogout(sid: string) {
  return requestClient.delete<{ sid: string }>(`/system/online/${sid}`);
}

/**
 * 强制下线某个用户的全部会话
 *
 * @param userId 用户 ID
 */
async function forceLogoutUser(userId: string) {
  return requestClient.delete<{ userId: string }>(
    `/system/online/user/${userId}`,
  );
}

export { forceLogout, forceLogoutUser, getOnlineList };
