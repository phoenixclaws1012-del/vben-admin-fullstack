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
   * 执行 Lua 脚本，用于需要原子的多步操作。
   *
   * @param script Lua 脚本
   * @param keys 键列表
   * @param args 参数列表
   */
  async eval(
    script: string,
    keys: string[],
    args: (number | string)[],
  ): Promise<unknown> {
    return this.client.eval(script, keys.length, ...keys, ...args);
  }

  /**
   * 判断键是否存在。
   *
   * @param key 缓存键
   */
  async exists(key: string): Promise<boolean> {
    return (await this.client.exists(key)) === 1;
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
   * 删除 Hash 中的字段。
   *
   * @param key 缓存键
   * @param fields 字段名
   */
  async hdel(key: string, ...fields: string[]) {
    if (fields.length > 0) {
      await this.client.hdel(key, ...fields);
    }
  }

  /**
   * 读取整个 Hash。
   *
   * @param key 缓存键
   */
  async hgetall(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  /**
   * 写入 Hash 字段。
   *
   * @param key 缓存键
   * @param values 字段与值
   */
  async hset(key: string, values: Record<string, number | string>) {
    await this.client.hset(key, values);
  }

  /**
   * 原子自增。
   *
   * @param key 缓存键
   */
  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  /**
   * 原子按整数增量累加。
   *
   * @param key 缓存键
   * @param amount 增量（可为负用于回滚）
   */
  async incrBy(key: string, amount: number): Promise<number> {
    return this.client.incrby(key, amount);
  }

  /**
   * 原子按浮点增量累加（成本等小数计量）。
   *
   * @param key 缓存键
   * @param amount 增量（可为负用于回滚）
   */
  async incrByFloat(key: string, amount: number): Promise<number> {
    const result = await this.client.incrbyfloat(key, amount);
    return Number(result);
  }

  /**
   * 读取 Redis INFO，解析为键值对。
   *
   * @param section 可选分区，如 `memory`
   */
  async info(section?: string): Promise<Record<string, string>> {
    const text = section
      ? await this.client.info(section)
      : await this.client.info();
    const result: Record<string, string> = {};
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const index = trimmed.indexOf(':');
      if (index <= 0) continue;
      result[trimmed.slice(0, index)] = trimmed.slice(index + 1);
    }
    return result;
  }

  /**
   * 读取列表区间，`stop` 传 -1 表示到末尾。
   *
   * @param key 缓存键
   * @param start 起始下标
   * @param stop 结束下标
   */
  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    return this.client.lrange(key, start, stop);
  }

  /**
   * 裁剪列表，只保留区间内的元素。
   *
   * @param key 缓存键
   * @param start 起始下标
   * @param stop 结束下标
   */
  async ltrim(key: string, start: number, stop: number): Promise<void> {
    await this.client.ltrim(key, start, stop);
  }

  /** 应用关闭时释放 Redis 连接 */
  async onModuleDestroy() {
    await this.client.quit().catch(() => undefined);
  }

  /** Ping 一次 Redis，返回耗时毫秒；失败抛出异常 */
  async ping(): Promise<number> {
    const startedAt = Date.now();
    await this.client.ping();
    return Date.now() - startedAt;
  }

  /**
   * 向列表尾部追加元素，用于消息流 chunk 日志。
   *
   * @param key 缓存键
   * @param values 追加值
   */
  async rpush(key: string, ...values: string[]): Promise<number> {
    if (values.length === 0) return 0;
    return this.client.rpush(key, ...values);
  }

  /**
   * 把成员加入集合。
   *
   * @param key 缓存键
   * @param members 成员
   */
  async sadd(key: string, ...members: string[]) {
    if (members.length > 0) {
      await this.client.sadd(key, ...members);
    }
  }

  /**
   * 按模式扫描键。
   *
   * SCAN 可能返回重复键，这里统一去重；达到上限后停止，避免大库拖垮接口。
   *
   * @param pattern 匹配模式，如 `cache:menu:*`
   * @param limit 最多返回多少个键
   */
  async scanKeys(pattern: string, limit = 5000): Promise<string[]> {
    const keys = new Set<string>();
    let cursor = '0';
    do {
      const [next, batch] = await this.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        200,
      );
      cursor = next;
      for (const key of batch) keys.add(key);
      if (keys.size >= limit) break;
    } while (cursor !== '0');
    return [...keys].slice(0, limit);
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
   * 仅当键不存在时写入，用于会话串行锁。
   *
   * @param key 缓存键
   * @param value 写入值
   * @param ttlSeconds 过期时间（秒）
   * @returns 是否抢到锁
   */
  async setIfAbsent(
    key: string,
    value: string,
    ttlSeconds = 60,
  ): Promise<boolean> {
    const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
    return result === 'OK';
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

  /**
   * 读取集合全部成员。
   *
   * @param key 缓存键
   */
  async smembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  /**
   * 从集合中移除成员。
   *
   * @param key 缓存键
   * @param members 成员
   */
  async srem(key: string, ...members: string[]) {
    if (members.length > 0) {
      await this.client.srem(key, ...members);
    }
  }

  /**
   * 批量删除键（异步回收内存）。
   *
   * @param keys 缓存键列表
   */
  async unlink(...keys: string[]) {
    if (keys.length > 0) {
      await this.client.unlink(...keys);
    }
  }

  /**
   * 写入有序集合。
   *
   * @param key 缓存键
   * @param score 分值
   * @param member 成员
   */
  async zadd(key: string, score: number, member: string) {
    await this.client.zadd(key, score, member);
  }

  /**
   * 读取有序集合区间，按分值升序。
   *
   * @param key 缓存键
   * @param start 起始下标
   * @param stop 结束下标，-1 表示末尾
   */
  async zrange(key: string, start: number, stop: number): Promise<string[]> {
    return this.client.zrange(key, start, stop);
  }

  /**
   * 从有序集合移除成员。
   *
   * @param key 缓存键
   * @param members 成员
   */
  async zrem(key: string, ...members: string[]) {
    if (members.length > 0) {
      await this.client.zrem(key, ...members);
    }
  }
}
