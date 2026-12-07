import { DictService } from './dict.service';

describe('dictService', () => {
  it('手动刷新缓存时递增版本并清理全量缓存', async () => {
    const redis = {
      del: jest.fn().mockResolvedValue(1),
      get: jest.fn().mockResolvedValue('5'),
      incr: jest.fn().mockResolvedValue(5),
    };
    const service = new DictService({} as any, {} as any, redis as any);

    const result = await service.refreshCache();

    expect(redis.incr).toHaveBeenCalledWith('dict:version');
    expect(redis.del).toHaveBeenCalledWith('cache:dict:all');
    expect(result).toEqual({ version: 5 });
  });
});
