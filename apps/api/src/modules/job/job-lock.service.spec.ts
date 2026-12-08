import type { RedisService } from '../../redis/redis.service';

import { JobLockService } from './job-lock.service';

/** 构造只带 raw 的 Redis 替身 */
function createService(raw: Record<string, jest.Mock>) {
  return new JobLockService({ raw } as unknown as RedisService);
}

describe('jobLockService', () => {
  it('抢占成功返回 token，释放时走 Lua 比对脚本', async () => {
    const raw = {
      eval: jest.fn().mockResolvedValue(1),
      set: jest.fn().mockResolvedValue('OK'),
    };
    const service = createService(raw);
    const lock = await service.acquire('job-1');
    expect(lock).not.toBeNull();
    if (!lock) throw new Error('锁未创建');
    expect(lock.key).toBe('job:lock:job-1');
    expect(lock.token).toContain(service.workerId);
    expect(raw.set).toHaveBeenCalledWith(
      'job:lock:job-1',
      lock.token,
      'PX',
      60_000,
      'NX',
    );

    await service.release(lock);
    expect(raw.eval).toHaveBeenCalledWith(
      expect.stringContaining('redis.call'),
      1,
      lock.key,
      lock.token,
    );
  });

  it('锁已被占用时返回 null', async () => {
    const raw = {
      eval: jest.fn(),
      set: jest.fn().mockResolvedValue(null),
    };
    const service = createService(raw);
    await expect(service.acquire('job-2')).resolves.toBeNull();
  });

  it('分钟去重键按任务与分钟抢占', async () => {
    const raw = {
      eval: jest.fn(),
      set: jest.fn().mockResolvedValueOnce('OK').mockResolvedValueOnce(null),
    };
    const service = createService(raw);
    await expect(service.claimMinute('job-3', '2026-12-8-10-30')).resolves.toBe(
      true,
    );
    await expect(service.claimMinute('job-3', '2026-12-8-10-30')).resolves.toBe(
      false,
    );
    expect(raw.set).toHaveBeenNthCalledWith(
      1,
      'job:minute:job-3:2026-12-8-10-30',
      '1',
      'EX',
      120,
      'NX',
    );
  });

  it('执行期间按间隔续期，停止后不再续期', async () => {
    jest.useFakeTimers();
    const raw = {
      eval: jest.fn().mockResolvedValue(1),
      set: jest.fn(),
    };
    const service = createService(raw);
    const stop = service.startRenewal({ key: 'job:lock:job-4', token: 't' });

    await jest.advanceTimersByTimeAsync(20_000);
    expect(raw.eval).toHaveBeenCalledTimes(1);

    stop();
    await jest.advanceTimersByTimeAsync(20_000);
    expect(raw.eval).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
