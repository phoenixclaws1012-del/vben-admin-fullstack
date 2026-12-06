import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Redis 访问封装。
 *
 * 提供字符串、JSON 读写和自增等常用操作，并在模块销毁时关闭连接。
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  /** 获取原始 ioredis 客户端，供特殊场景使用 */
  get raw() {
    return this.client;
  }

  private readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis({
      host: config.get('REDIS_HOST', '127.0.0.1'),
      port: Number(config.get('REDIS_PORT', 6379)),
      password: config.get('REDIS_PASSWORD') || undefined,
      lazyConnect: false,
      maxRetriesPerRequest: 2,
    });
    this.client.on('error', (error) => {
      // 避免 Redis 抖动导致进程崩溃
      console.error('[redis]', error?.message ?? error);
    });
  }

  /**
   * 删除一个或多个缓存键。
   *
   * @param keys 缓存键列表
   */
  async del(...keys: string[]) {
    if (keys.length > 0) {
      await this.client.del(...keys);
    }
  }

  /**
   * 设置键的过期时间（秒）。
   *
   * @param key 缓存键
   * @param seconds 过期秒数
   */
  async expire(key: string, seconds: number) {
    await this.client.expire(key, seconds);
  }

  /**
   * 读取字符串值。
   *
   * @param key 缓存键
   */
  async get(key: string): Promise<null | string> {
    return this.client.get(key);
  }

  /**
   * 读取并反序列化 JSON；解析失败返回 null。
   *
   * @param key 缓存键
   */
  async getJson<T = any>(key: string): Promise<null | T> {
    const value = await this.client.get(key);
    if (!value) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }

  /**
   * 原子自增。
   *
   * @param key 缓存键
   */
  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  /** 应用关闭时释放 Redis 连接 */
  async onModuleDestroy() {
    await this.client.quit().catch(() => undefined);
  }

  /**
   * 写入字符串，可选过期时间。
   *
   * @param key 缓存键
   * @param value 缓存值
   * @param ttlSeconds 过期秒数
   */
  async set(key: string, value: string, ttlSeconds?: number) {
    await (ttlSeconds
      ? this.client.set(key, value, 'EX', ttlSeconds)
      : this.client.set(key, value));
  }

  /**
   * 序列化并写入 JSON。
   *
   * @param key 缓存键
   * @param value 任意可序列化值
   * @param ttlSeconds 过期秒数
   */
  async setJson(key: string, value: unknown, ttlSeconds?: number) {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }
}
