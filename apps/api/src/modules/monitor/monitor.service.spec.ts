import { MonitorService } from './monitor.service';

describe('monitor service', () => {
  let dataSource: { query: jest.Mock };
  let redis: {
    info: jest.Mock;
    ping: jest.Mock;
    raw: { dbsize: jest.Mock };
  };
  let service: MonitorService;

  beforeEach(() => {
    dataSource = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('pg_stat_activity')) return [{ count: 3 }];
        return [{ '?column?': 1 }];
      }),
    };
    redis = {
      info: jest.fn().mockResolvedValue({
        connected_clients: '2',
        keyspace_hits: '90',
        keyspace_misses: '10',
        redis_version: '7.2.0',
        used_memory_human: '1.5M',
      }),
      ping: jest.fn().mockResolvedValue(1),
      raw: { dbsize: jest.fn().mockResolvedValue(42) },
    };
    service = new MonitorService(dataSource as any, redis as any);
  });

  it('返回 CPU、内存、磁盘与依赖状态', async () => {
    const snapshot = await service.snapshot();

    expect(snapshot.cpu.cores).toBeGreaterThan(0);
    expect(snapshot.cpu.usagePercent).toBeGreaterThanOrEqual(0);
    expect(snapshot.memory.total).toBeGreaterThan(0);
    expect(snapshot.disk.total).toBeGreaterThan(0);
    expect(snapshot.node.pid).toBe(process.pid);
    expect(snapshot.database).toMatchObject({
      connected: true,
      connections: 3,
    });
    expect(snapshot.csvWorker).toMatchObject({
      active: 0,
      enabled: false,
      queued: 0,
    });
    expect(snapshot.redis).toMatchObject({
      connected: true,
      hitRate: 90,
      keys: 42,
      version: '7.2.0',
    });
  });

  it('依赖异常时返回 connected=false 而不是抛错', async () => {
    dataSource.query.mockRejectedValue(new Error('db down'));
    redis.ping.mockRejectedValue(new Error('redis down'));

    const snapshot = await service.snapshot();
    expect(snapshot.database.connected).toBe(false);
    expect(snapshot.database.error).toContain('db down');
    expect(snapshot.redis.connected).toBe(false);
    expect(snapshot.redis.error).toContain('redis down');
  });
});
