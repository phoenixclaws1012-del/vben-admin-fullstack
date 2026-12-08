import { CacheService } from './cache.service';

describe('cache service', () => {
  let redis: { scanKeys: jest.Mock; unlink: jest.Mock };
  let service: CacheService;

  beforeEach(() => {
    redis = {
      scanKeys: jest.fn(async (pattern: string) => {
        if (pattern === 'cache:menu:*') {
          return ['cache:menu:all', 'cache:menu:extra'];
        }
        if (pattern === 'cache:dict:*') return ['cache:dict:all'];
        return [];
      }),
      unlink: jest.fn().mockResolvedValue(1),
    };
    service = new CacheService(redis as any);
  });

  it('按分组统计键数量并标记是否可清理', async () => {
    const result = await service.groups();
    const menu = result.groups.find((item) => item.key === 'menu');
    const dict = result.groups.find((item) => item.key === 'dict');
    expect(menu).toMatchObject({ clearable: true, count: 2 });
    expect(dict).toMatchObject({ clearable: false, count: 1 });
  });

  it('字典、参数与会话分组禁止在此清理', async () => {
    await expect(service.clear('dict')).rejects.toBeDefined();
    await expect(service.clear('config')).rejects.toBeDefined();
    await expect(service.clear('session')).rejects.toBeDefined();
    expect(redis.unlink).not.toHaveBeenCalled();
  });

  it('可清理分组会删除扫描到的键', async () => {
    const result = await service.clear('menu');
    expect(result).toEqual({ cleared: 2, group: 'menu' });
    expect(redis.unlink).toHaveBeenCalledWith(
      'cache:menu:all',
      'cache:menu:extra',
    );
  });

  it('未知分组直接拒绝', async () => {
    await expect(service.clear('unknown')).rejects.toBeDefined();
  });
});
