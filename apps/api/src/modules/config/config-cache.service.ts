import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { RedisService } from '../../redis/redis.service';
import { decryptSecret } from './config-crypto.util';
import { castValue, decryptValue, isEncryptedValue } from './config-value';
import { CACHE_ALL, CACHE_PUBLIC } from './config.constants';
import { ConfigEntity } from './entities/config.entity';

/**
 * 参数缓存：全量键值（仅存密文）与公开参数，写入后统一失效。
 */
@Injectable()
export class ConfigCacheService {
  constructor(
    @InjectRepository(ConfigEntity)
    private readonly repo: Repository<ConfigEntity>,
    private readonly redis: RedisService,
  ) {}

  /**
   * 读取全量参数并缓存 60 秒。
   *
   * 缓存里只放密文，读取时再解密，避免敏感值以明文进入 Redis。
   */
  async getMap(): Promise<Record<string, null | string>> {
    type CachedValue = { encrypted: boolean; value: null | string };
    let stored =
      await this.redis.getJson<Record<string, CachedValue>>(CACHE_ALL);
    if (!stored) {
      const rows = await this.repo.find({
        select: ['configKey', 'configValue', 'isEncrypted'],
      });
      stored = {};
      for (const row of rows) {
        stored[row.configKey] = {
          encrypted: isEncryptedValue(row),
          value: row.configValue,
        };
      }
      await this.redis.setJson(CACHE_ALL, stored, 60);
    }
    const map: Record<string, null | string> = {};
    for (const [key, item] of Object.entries(stored)) {
      map[key] = item.encrypted ? decryptSecret(item.value ?? '') : item.value;
    }
    return map;
  }

  /** 写入后失效缓存 */
  async invalidate() {
    await this.redis.del(CACHE_ALL, CACHE_PUBLIC);
  }

  /** 公开参数，供前端启动时拉取分页、上传限制与水印开关 */
  async publicConfigs() {
    const cached = await this.redis.getJson<Record<string, any>>(CACHE_PUBLIC);
    if (cached) return cached;
    const rows = await this.repo.find({
      order: { configKey: 'ASC' },
      where: { isPublic: true },
    });
    const result: Record<string, any> = {};
    for (const row of rows) {
      if (!row.isSecret) {
        result[row.configKey] = castValue(decryptValue(row), row.valueType);
      }
    }
    await this.redis.setJson(CACHE_PUBLIC, result, 60);
    return result;
  }
}
