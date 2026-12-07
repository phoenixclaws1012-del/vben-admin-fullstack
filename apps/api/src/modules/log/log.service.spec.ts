import { LogService } from './log.service';

describe('logService 日志保留', () => {
  let execute: jest.Mock;
  let queryBuilder: any;
  let service: LogService;

  beforeEach(() => {
    execute = jest.fn().mockResolvedValue({ affected: 3 });
    queryBuilder = {
      delete: jest.fn().mockReturnThis(),
      execute,
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
    };
    const repo = {
      createQueryBuilder: jest.fn(() => queryBuilder),
    } as any;
    const config = {
      get: jest.fn((_key: string, fallback: any) => fallback),
    } as any;
    service = new LogService(
      repo,
      config,
      {
        resolve: jest.fn().mockResolvedValue({
          all: true,
          deptIds: [],
          selfOnly: false,
          userId: '',
        }),
      } as any,
      {
        resolveMany: jest.fn().mockResolvedValue(new Map()),
      } as any,
    );
  });

  it('按保留天数删除过期日志', async () => {
    const result = await service.cleanupExpired(180);

    expect(queryBuilder.where).toHaveBeenCalledWith(
      'create_time < :cutoff',
      expect.objectContaining({ cutoff: expect.any(Date) }),
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(result.deleted).toBe(3);
  });

  it('保留天数为 0 时不执行删除', async () => {
    const result = await service.cleanupExpired(0);

    expect(execute).not.toHaveBeenCalled();
    expect(result.deleted).toBe(0);
  });
});
