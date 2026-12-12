import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { RedisService } from '../../../redis/redis.service';
import { AgentQuotaException } from './agent-quota.exception';
import { AgentQuotaService } from './agent-quota.service';

/** 内存版 Redis 桩，模拟 INCRBY / 比较 / 回滚的原子语义 */
function makeRedisStub() {
  const store = new Map<string, number>();
  const stub = {
    eval: jest.fn(async (_script: string, keys: string[], args: string[]) => {
      const key = keys[0];
      const amount = Number(args[0]);
      const limit = Number(args[1]);
      const current = (store.get(key) ?? 0) + amount;
      if (current > limit) {
        store.set(key, current - amount);
        return -1;
      }
      store.set(key, current);
      return current;
    }),
    incrBy: jest.fn(async (key: string, amount: number) => {
      const next = (store.get(key) ?? 0) + amount;
      store.set(key, next);
      return next;
    }),
    incrByFloat: jest.fn(async (key: string, amount: number) => {
      const next = (store.get(key) ?? 0) + amount;
      store.set(key, next);
      return next;
    }),
    expire: jest.fn(async () => undefined),
    get: jest.fn(async (key: string) =>
      store.has(key) ? String(store.get(key)) : null,
    ),
  };
  return { stub, store };
}

function makeConfig(overrides: Record<string, number>) {
  return {
    get: jest.fn((key: string) =>
      overrides[key] === undefined ? undefined : String(overrides[key]),
    ),
  };
}

async function buildService(overrides: Record<string, number>) {
  const { stub, store } = makeRedisStub();
  const moduleRef = await Test.createTestingModule({
    providers: [
      AgentQuotaService,
      { provide: RedisService, useValue: stub },
      { provide: ConfigService, useValue: makeConfig(overrides) },
    ],
  }).compile();
  return {
    service: moduleRef.get(AgentQuotaService),
    redis: stub,
    store,
  };
}

function today(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  const date = `${now.getDate()}`.padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

describe('agent quota service', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('请求数未超限：预占成功，释放后计数回滚', async () => {
    const { service, store } = await buildService({
      AGENT_DAILY_REQUESTS_PER_USER: 2,
    });
    const release = await service.reserveRequest('u1');
    const reqKey = [...store.keys()].find((key) =>
      key.startsWith('agent:quota:req:u1'),
    );
    expect(reqKey ? (store.get(reqKey) ?? 0) : 0).toBe(1);
    await release();
    expect(reqKey ? (store.get(reqKey) ?? 0) : 0).toBe(0);
  });

  it('请求数超限：第二次预占抛 429 并回滚', async () => {
    const { service, store } = await buildService({
      AGENT_DAILY_REQUESTS_PER_USER: 1,
    });
    await service.reserveRequest('u1');
    await expect(service.reserveRequest('u1')).rejects.toMatchObject({
      status: 429,
      retryAfter: expect.any(Number),
    });
    const reqKey = [...store.keys()].find((key) =>
      key.startsWith('agent:quota:req:u1'),
    );
    expect(reqKey ? (store.get(reqKey) ?? 0) : 0).toBe(1);
  });

  it('token 用量已达上限：预检抛 429（tokens 维度）', async () => {
    const { service, store } = await buildService({
      AGENT_DAILY_TOKENS_PER_USER: 100,
    });
    store.set(`agent:quota:tokens:u1:${today()}`, 100);

    const error = await service
      .assertBudget('u1', 'agent-a')
      .catch((error_) => error_);
    expect(error).toBeInstanceOf(AgentQuotaException);
    expect(error.getResponse()).toMatchObject({
      errorCode: 'AGENT_QUOTA_EXCEEDED',
      details: { dimension: 'tokens', limit: 100, used: 100 },
    });
  });

  it('成本已达上限：预检抛 429（cost 维度）', async () => {
    const { service, store } = await buildService({
      AGENT_DAILY_COST_PER_AGENT: 5,
    });
    store.set(`agent:quota:cost:agent-a:${today()}`, 5);

    const error = await service
      .assertBudget('u1', 'agent-a')
      .catch((error_) => error_);
    expect(error).toBeInstanceOf(AgentQuotaException);
    expect(error.getResponse()).toMatchObject({
      details: { dimension: 'cost', limit: 5, used: 5 },
    });
  });

  it('阈值为 0 表示不限制：预占与预检均放行', async () => {
    const { service, store } = await buildService({
      AGENT_DAILY_REQUESTS_PER_USER: 0,
      AGENT_DAILY_TOKENS_PER_USER: 0,
      AGENT_DAILY_COST_PER_AGENT: 0,
    });
    const release = await service.reserveRequest('u1');
    await release();
    await expect(
      service.assertBudget('u1', 'agent-a'),
    ).resolves.toBeUndefined();
    expect(store.size).toBe(0);
  });

  it('跨天生成新键：日期后缀变化后计数互不影响', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-11T10:00:00'));
    const first = await buildService({ AGENT_DAILY_REQUESTS_PER_USER: 2 });
    await first.service.reserveRequest('u1');
    const firstKey = [...first.store.keys()][0];
    expect(firstKey).toContain('2026-12-11');

    jest.useFakeTimers().setSystemTime(new Date('2026-12-12T08:00:00'));
    const second = await buildService({ AGENT_DAILY_REQUESTS_PER_USER: 2 });
    await second.service.reserveRequest('u1');
    const secondKey = [...second.store.keys()][0];
    expect(secondKey).toContain('2026-12-12');
    expect(secondKey).not.toBe(firstKey);
  });

  it('缓存异常时 fail-open：预占放行、预检放行、用量累加不抛错', async () => {
    const failingRedis = {
      eval: jest.fn().mockRejectedValue(new Error('redis down')),
      incrBy: jest.fn().mockRejectedValue(new Error('redis down')),
      incrByFloat: jest.fn().mockRejectedValue(new Error('redis down')),
      expire: jest.fn().mockRejectedValue(new Error('redis down')),
      get: jest.fn().mockRejectedValue(new Error('redis down')),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        AgentQuotaService,
        { provide: RedisService, useValue: failingRedis },
        { provide: ConfigService, useValue: makeConfig({}) },
      ],
    }).compile();
    const service = moduleRef.get(AgentQuotaService);

    const release = await service.reserveRequest('u1');
    await release();
    await expect(
      service.assertBudget('u1', 'agent-a'),
    ).resolves.toBeUndefined();
    await expect(
      service.recordUsage('u1', 'agent-a', 100, 0.2),
    ).resolves.toBeUndefined();
  });

  it('并发预占：同一限额只放行一个，另一个回滚', async () => {
    const { service, store } = await buildService({
      AGENT_DAILY_REQUESTS_PER_USER: 1,
    });
    const results = await Promise.allSettled([
      service.reserveRequest('u1'),
      service.reserveRequest('u1'),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reqKey = [...store.keys()].find((key) =>
      key.startsWith('agent:quota:req:u1'),
    );
    expect(reqKey ? (store.get(reqKey) ?? 0) : 0).toBe(1);
  });
});
