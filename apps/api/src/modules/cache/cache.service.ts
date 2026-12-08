import type {
  CacheGroup,
  CacheGroupsResult,
  ClearCacheResult,
} from '@vben/contracts';

import { BadRequestException, Injectable } from '@nestjs/common';

import { formatDateTime } from '../../common/date.util';
import { RedisService } from '../../redis/redis.service';

/** 缓存分组定义 */
interface CacheGroupDef {
  /** 分组键，前端据此展示名称 */
  key: string;
  /** 键匹配模式，支持多个 */
  patterns: string[];
  /** 是否允许在此页清理 */
  clearable: boolean;
}

/**
 * 可展示的缓存分组。
 *
 * 字典、参数与会话有各自的维护入口，这里只读，避免误清导致登录态或业务配置丢失。
 */
const GROUPS: CacheGroupDef[] = [
  { clearable: true, key: 'menu', patterns: ['cache:menu:*'] },
  { clearable: true, key: 'loginFail', patterns: ['auth:login:fail:*'] },
  { clearable: false, key: 'dict', patterns: ['cache:dict:*'] },
  { clearable: false, key: 'config', patterns: ['cache:config:*'] },
  {
    clearable: false,
    key: 'session',
    patterns: ['auth:session:*', 'auth:sessions', 'auth:user:*'],
  },
];

/** 单次清理最多处理的键数量 */
const CLEAR_LIMIT = 10_000;

/** 单次 UNLINK 的批量大小 */
const UNLINK_BATCH = 200;

/**
 * 缓存管理服务。
 *
 * 只做「按白名单分组统计与清理」，不暴露全量 key，也不允许清理登录会话。
 */
@Injectable()
export class CacheService {
  constructor(private readonly redis: RedisService) {}

  /**
   * 按分组清理缓存。
   *
   * @param groupKey 分组键
   */
  async clear(groupKey: string): Promise<ClearCacheResult> {
    const group = GROUPS.find((item) => item.key === groupKey);
    if (!group) throw new BadRequestException('缓存分组不存在');
    if (!group.clearable) {
      throw new BadRequestException('该缓存分组不允许在此清理');
    }

    const keys = await this.scanGroup(group);
    let cleared = 0;
    for (let index = 0; index < keys.length; index += UNLINK_BATCH) {
      const batch = keys.slice(index, index + UNLINK_BATCH);
      await this.redis.unlink(...batch);
      cleared += batch.length;
    }
    return { cleared, group: group.key };
  }

  /** 统计各分组的键数量与样例 */
  async groups(): Promise<CacheGroupsResult> {
    const groups: CacheGroup[] = [];
    let totalKeys = 0;
    for (const group of GROUPS) {
      const keys = await this.scanGroup(group);
      totalKeys += keys.length;
      groups.push({
        clearable: group.clearable,
        count: keys.length,
        key: group.key,
        prefix: group.patterns.join(', '),
        samples: keys.slice(0, 5),
      });
    }
    return {
      groups,
      scannedAt: formatDateTime(new Date()),
      totalKeys,
    };
  }

  /** 扫描分组下的全部键 */
  private async scanGroup(group: CacheGroupDef): Promise<string[]> {
    const keys = new Set<string>();
    for (const pattern of group.patterns) {
      const matched = await this.redis.scanKeys(pattern, CLEAR_LIMIT);
      for (const key of matched) keys.add(key);
    }
    return [...keys];
  }
}
