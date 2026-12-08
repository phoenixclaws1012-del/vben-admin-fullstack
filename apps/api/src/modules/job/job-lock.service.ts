import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';

import { Injectable, Logger } from '@nestjs/common';

import { RedisService } from '../../redis/redis.service';

/** 锁租期：60 秒，执行期间每 20 秒续期一次 */
const LOCK_TTL_MS = 60_000;

/** 续期间隔 */
const RENEW_INTERVAL_MS = 20_000;

/** 调度去重键保留时长：覆盖当前分钟即可 */
const MINUTE_CLAIM_TTL_SECONDS = 120;

/** 仅当 token 匹配时删除，避免误删其他实例的锁 */
const RELEASE_SCRIPT = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('del', KEYS[1])
end
return 0
`;

/** 仅当 token 匹配时续期 */
const RENEW_SCRIPT = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('pexpire', KEYS[1], ARGV[2])
end
return 0
`;

/** 任务执行锁 */
export interface JobLock {
  /** Redis 键 */
  key: string;
  /** 持有者 token，释放和续期时校验 */
  token: string;
}

/**
 * 定时任务分布式锁。
 *
 * 用 Redis `SET NX PX` 抢占执行权，执行中定时续期，结束后用 Lua
 * 比对 token 释放；另用「任务 + 分钟」去重键避免多实例在同一分钟重复触发。
 */
@Injectable()
export class JobLockService {
  /** 当前实例标识，写入执行记录便于排查 */
  readonly workerId = `${hostname().slice(0, 80)}#${process.pid}`;

  private readonly logger = new Logger(JobLockService.name);

  constructor(private readonly redis: RedisService) {}

  /**
   * 尝试获取分布式锁。
   *
   * @param resourceId 资源 ID
   * @param namespace 键前缀，默认 job
   */
  async acquire(
    resourceId: string,
    namespace = 'job',
  ): Promise<JobLock | null> {
    const key = `${namespace}:lock:${resourceId}`;
    const token = `${this.workerId}:${randomUUID()}`;
    const result = await this.redis.raw.set(
      key,
      token,
      'PX',
      LOCK_TTL_MS,
      'NX',
    );
    return result === 'OK' ? { key, token } : null;
  }

  /**
   * 抢占当前分钟的调度权。
   *
   * @param jobId 任务 ID
   * @param minuteKey 分钟键
   */
  async claimMinute(jobId: string, minuteKey: string): Promise<boolean> {
    const key = `job:minute:${jobId}:${minuteKey}`;
    const result = await this.redis.raw.set(
      key,
      '1',
      'EX',
      MINUTE_CLAIM_TTL_SECONDS,
      'NX',
    );
    return result === 'OK';
  }

  /**
   * 释放锁；token 不匹配时不会删除。
   *
   * @param lock 执行锁
   */
  async release(lock: JobLock) {
    try {
      await this.redis.raw.eval(RELEASE_SCRIPT, 1, lock.key, lock.token);
    } catch (error) {
      this.logger.warn(`释放任务锁失败：${(error as Error).message}`);
    }
  }

  /**
   * 开始自动续期，返回停止函数。
   *
   * @param lock 执行锁
   */
  startRenewal(lock: JobLock): () => void {
    const timer = setInterval(() => {
      void this.renew(lock);
    }, RENEW_INTERVAL_MS);
    timer.unref();
    return () => clearInterval(timer);
  }

  /** 续期；失败只告警，不中断正在执行的任务 */
  private async renew(lock: JobLock) {
    try {
      const renewed = await this.redis.raw.eval(
        RENEW_SCRIPT,
        1,
        lock.key,
        lock.token,
        LOCK_TTL_MS,
      );
      if (Number(renewed) !== 1) {
        this.logger.warn(`任务锁已丢失或过期：${lock.key}`);
      }
    } catch (error) {
      this.logger.warn(`续期任务锁失败：${(error as Error).message}`);
    }
  }
}
