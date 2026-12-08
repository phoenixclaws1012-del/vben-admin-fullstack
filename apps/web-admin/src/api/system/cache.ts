import type {
  CacheGroup as CacheGroupContract,
  CacheGroupsResult as CacheGroupsResultContract,
  ClearCacheResult as ClearCacheResultContract,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemCacheApi {
  export type CacheGroup = CacheGroupContract;
  export type CacheGroupsResult = CacheGroupsResultContract;
  export type ClearCacheResult = ClearCacheResultContract;
}

/**
 * 获取缓存分组与键数量
 */
async function getCacheGroups() {
  return requestClient.get<SystemCacheApi.CacheGroupsResult>(
    '/system/cache/groups',
  );
}

/**
 * 按分组清理缓存
 *
 * @param group 分组键
 */
async function clearCache(group: string) {
  return requestClient.post<SystemCacheApi.ClearCacheResult>(
    '/system/cache/clear',
    { group },
  );
}

export { clearCache, getCacheGroups };
