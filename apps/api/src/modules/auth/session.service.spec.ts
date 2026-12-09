import { createHash } from 'node:crypto';

import { SessionService } from './session.service';

/** 内存版 Redis，只实现会话服务用到的命令 */
function createRedisStub() {
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Set<string>>();
  const zsets = new Map<string, Map<string, number>>();

  const stub = {
    del: jest.fn(async (...keys: string[]) => {
      for (const key of keys) {
        hashes.delete(key);
        sets.delete(key);
        zsets.delete(key);
      }
    }),
    hgetall: jest.fn(async (key: string) => ({ ...hashes.get(key) })),
    hset: jest.fn(async (key: string, values: Record<string, string>) => {
      hashes.set(key, { ...hashes.get(key), ...values });
    }),
    raw: {
      multi: () => {
        const ops: Array<() => void> = [];
        const chain = {
          del: (...keys: string[]) => {
            ops.push(() => {
              for (const key of keys) {
                hashes.delete(key);
                sets.delete(key);
                zsets.delete(key);
              }
            });
            return chain;
          },
          exec: async () => {
            for (const op of ops) op();
            return [];
          },
          expire: () => chain,
          hset: (key: string, values: Record<string, string>) => {
            ops.push(() => {
              hashes.set(key, { ...hashes.get(key), ...values });
            });
            return chain;
          },
          sadd: (key: string, member: string) => {
            ops.push(() => {
              const set = sets.get(key) ?? new Set<string>();
              set.add(member);
              sets.set(key, set);
            });
            return chain;
          },
          srem: (key: string, ...members: string[]) => {
            ops.push(() => {
              for (const member of members) sets.get(key)?.delete(member);
            });
            return chain;
          },
          zadd: (key: string, score: number, member: string) => {
            ops.push(() => {
              const zset = zsets.get(key) ?? new Map<string, number>();
              zset.set(member, score);
              zsets.set(key, zset);
            });
            return chain;
          },
          zrem: (key: string, ...members: string[]) => {
            ops.push(() => {
              for (const member of members) zsets.get(key)?.delete(member);
            });
            return chain;
          },
        };
        return chain;
      },
      pipeline: () => {
        const ops: Array<() => unknown> = [];
        const chain = {
          exec: async () => ops.map((op) => [null, op()]),
          hget: (key: string, field: string) => {
            ops.push(() => hashes.get(key)?.[field] ?? null);
            return chain;
          },
        };
        return chain;
      },
      zrangebyscore: (
        key: string,
        min: number | string,
        max: number | string,
        ...rest: Array<number | string>
      ) => {
        const zset = zsets.get(key) ?? new Map<string, number>();
        const lower = min === '-inf' ? -Infinity : Number(min);
        const upper = max === '+inf' ? Infinity : Number(max);
        let members = [...zset.entries()]
          .filter(([, score]) => score >= lower && score <= upper)
          .toSorted((a, b) => a[1] - b[1])
          .map(([member]) => member);
        const limitAt = rest.indexOf('LIMIT');
        if (limitAt !== -1) {
          const offset = Number(rest[limitAt + 1]);
          const count = Number(rest[limitAt + 2]);
          members = members.slice(offset, offset + count);
        }
        return members;
      },
      zrevrange: (key: string) =>
        [...(zsets.get(key)?.entries() ?? [])]
          .toSorted((a, b) => b[1] - a[1])
          .map(([member]) => member),
    },
    smembers: jest.fn(async (key: string) => [...(sets.get(key) ?? [])]),
    srem: jest.fn(async (key: string, member: string) => {
      sets.get(key)?.delete(member);
    }),
    zrange: jest.fn(async (key: string) => [...(zsets.get(key)?.keys() ?? [])]),
    zadd: jest.fn(async (key: string, score: number, member: string) => {
      const zset = zsets.get(key) ?? new Map<string, number>();
      zset.set(member, score);
      zsets.set(key, zset);
    }),
    zrem: jest.fn(async (key: string, ...members: string[]) => {
      for (const member of members) zsets.get(key)?.delete(member);
    }),
  };
  return stub;
}

describe('session service', () => {
  let redis: ReturnType<typeof createRedisStub>;
  let configs: { getBoolean: jest.Mock; getNumber: jest.Mock };
  let service: SessionService;

  beforeEach(() => {
    redis = createRedisStub();
    configs = {
      getBoolean: jest.fn().mockResolvedValue(true),
      getNumber: jest.fn().mockResolvedValue(30),
    };
    service = new SessionService(redis as any, configs as any);
  });

  it('创建会话后可按 sid 读取并保留设备信息', async () => {
    await service.create(
      {
        deptId: 'd1',
        ip: '127.0.0.1',
        name: '管理员',
        refreshToken: 'refresh-token',
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
        userId: 'u1',
        username: 'admin',
      },
      'sid-1',
    );

    const session = await service.get('sid-1');
    expect(session).toMatchObject({
      browser: 'Chrome',
      deptId: 'd1',
      ip: '127.0.0.1',
      os: 'macOS',
      sid: 'sid-1',
      userId: 'u1',
      username: 'admin',
    });
    expect(await service.list()).toHaveLength(1);
  });

  it('强制下线后会话立即消失', async () => {
    await service.create(
      { refreshToken: 't', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    await service.revoke('sid-1');

    expect(await service.get('sid-1')).toBeNull();
    expect(await service.list()).toHaveLength(0);
  });

  it('注销用户会清理其全部会话', async () => {
    await service.create(
      { refreshToken: 't1', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    await service.create(
      { refreshToken: 't2', userId: 'u1', username: 'admin' },
      'sid-2',
    );
    await service.revokeUser('u1');

    expect(await service.get('sid-1')).toBeNull();
    expect(await service.get('sid-2')).toBeNull();
  });

  it('空闲超时按配置分钟数判断，0 表示不启用', async () => {
    await service.create(
      { refreshToken: 't', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    const session = await service.get('sid-1');
    expect(session).not.toBeNull();
    if (!session) return;

    configs.getNumber.mockResolvedValue(30);
    expect(await service.isIdleExpired(session)).toBe(false);

    const old = { ...session, lastActiveAt: Date.now() - 31 * 60_000 };
    expect(await service.isIdleExpired(old)).toBe(true);

    const reloaded = new SessionService(
      redis as any,
      {
        getBoolean: jest.fn(),
        getNumber: jest.fn().mockResolvedValue(0),
      } as any,
    );
    expect(await reloaded.isIdleExpired(old)).toBe(false);
  });

  it('空闲巡检按活跃索引捞出过期会话并批量清理', async () => {
    await service.create(
      { refreshToken: 't1', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    await service.create(
      { refreshToken: 't2', userId: 'u2', username: 'guest' },
      'sid-2',
    );
    const old = Date.now() - 31 * 60_000;
    await redis.hset('auth:session:sid-1', { lastActiveAt: String(old) });
    await redis.zadd('auth:sessions:active', old, 'sid-1');

    const expired = await service.findIdleExpired();
    expect(expired).toEqual(['sid-1']);
    expect(await service.revokeMany(expired)).toBe(1);

    expect(await service.get('sid-1')).toBeNull();
    expect(await service.get('sid-2')).not.toBeNull();
    expect(await service.list()).toHaveLength(1);
  });

  it('会话被 TTL 回收后批量清理只清索引，不计入数量', async () => {
    await service.create(
      { refreshToken: 't', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    await redis.del('auth:session:sid-1');

    expect(await service.revokeMany(['sid-1'])).toBe(0);
    expect(await service.findIdleExpired()).toEqual([]);
    expect(await service.list()).toHaveLength(0);
  });

  it('touch 会同步活跃索引，活跃会话不会被判为空闲', async () => {
    await service.create(
      { refreshToken: 't', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    const session = await service.get('sid-1');
    expect(session).not.toBeNull();
    if (!session) return;

    const old = Date.now() - 31 * 60_000;
    await redis.hset('auth:session:sid-1', { lastActiveAt: String(old) });
    await redis.zadd('auth:sessions:active', old, 'sid-1');
    expect(await service.findIdleExpired()).toEqual(['sid-1']);

    await service.touch({ ...session, lastActiveAt: old });
    expect(await service.findIdleExpired()).toEqual([]);
  });

  it('空闲超时关闭时不返回任何过期会话', async () => {
    await service.create(
      { refreshToken: 't', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    await redis.zadd('auth:sessions:active', 0, 'sid-1');
    configs.getNumber.mockResolvedValue(0);

    expect(await service.findIdleExpired()).toEqual([]);
  });

  it('refresh token 只与创建时绑定的值匹配', async () => {
    await service.create(
      { refreshToken: 'token-a', userId: 'u1', username: 'admin' },
      'sid-1',
    );
    const session = await service.get('sid-1');
    expect(session).not.toBeNull();
    if (!session) return;

    expect(service.isSameRefreshToken(session, 'token-a')).toBe(true);
    expect(service.isSameRefreshToken(session, 'token-b')).toBe(false);
    expect(session.refreshHash).toBe(
      createHash('sha256').update('token-a').digest('hex'),
    );
  });
});
