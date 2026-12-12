import type { JobEntity } from './entities/job.entity';

import { ConflictException } from '@nestjs/common';

import { JobService } from './job.service';

/** 构造执行锁替身 */
function createLocks(acquired = true) {
  return {
    acquire: jest
      .fn()
      .mockResolvedValue(
        acquired ? { key: 'job:lock:test', token: 't' } : null,
      ),
    release: jest.fn().mockResolvedValue(undefined),
    startRenewal: jest.fn(() => jest.fn()),
    workerId: 'test-host#1',
  };
}

/** 构造任务实体 */
function createJob(overrides: Partial<JobEntity> = {}) {
  return {
    cron: '*/5 * * * *',
    handler: 'sessionCleanup',
    id: 'job-1',
    name: '测试任务',
    retryInterval: 0,
    retryTimes: 1,
    ...overrides,
  } as unknown as JobEntity;
}

describe('jobService 执行与重试', () => {
  it('失败后按配置重试，成功时返回实际尝试次数', async () => {
    const save = jest.fn().mockResolvedValue({});
    const insert = jest.fn().mockResolvedValue({});
    const run = jest
      .fn()
      .mockRejectedValueOnce(new Error('临时失败'))
      .mockResolvedValueOnce('清理 1 个会话');
    const locks = createLocks();
    const service = new JobService(
      { save } as any,
      { insert } as any,
      { run } as any,
      locks as any,
    );

    const job = createJob({ retryTimes: 2 });
    const result = await service.execute(job, 'cron');

    expect(result.status).toBe(1);
    expect(result.attempts).toBe(2);
    expect(run).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert.mock.calls.map((call) => call[0].attempt)).toEqual([1, 2]);
    expect(insert.mock.calls[0][0]).toMatchObject({
      message: '临时失败',
      status: 0,
      workerId: 'test-host#1',
    });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ lastStatus: 1 }),
    );
    expect(locks.release).toHaveBeenCalled();
  });

  it('重试耗尽后记录最后一次失败', async () => {
    const save = jest.fn().mockResolvedValue({});
    const insert = jest.fn().mockResolvedValue({});
    const run = jest.fn().mockRejectedValue(new Error('持续失败'));
    const service = new JobService(
      { save } as any,
      { insert } as any,
      { run } as any,
      createLocks() as any,
    );

    const result = await service.execute(createJob({ retryTimes: 2 }), 'cron');

    expect(result.status).toBe(0);
    expect(result.attempts).toBe(3);
    expect(run).toHaveBeenCalledTimes(3);
    expect(insert).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ lastMessage: '持续失败', lastStatus: 0 }),
    );
  });

  it('手动执行抢不到锁时返回 409，不执行处理器', async () => {
    const run = jest.fn();
    const locks = createLocks(false);
    const service = new JobService(
      { save: jest.fn() } as any,
      { insert: jest.fn() } as any,
      { run } as any,
      locks as any,
    );

    await expect(service.execute(createJob(), 'manual')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(run).not.toHaveBeenCalled();
    expect(locks.release).not.toHaveBeenCalled();
  });
});
