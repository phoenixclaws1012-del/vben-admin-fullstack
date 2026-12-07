import { LogService } from './log.service';

describe('logService 日志保留', () => {
  let execute: jest.Mock;
  let managerQuery: jest.Mock;
  let archiveExecute: jest.Mock;
  let queryBuilder: any;
  let archiveQueryBuilder: any;
  let service: LogService;

  beforeEach(() => {
    execute = jest.fn().mockResolvedValue({ affected: 3 });
    queryBuilder = {
      delete: jest.fn().mockReturnThis(),
      execute,
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
    };
    managerQuery = jest
      .fn()
      .mockResolvedValue([{ id: 'log-1' }, { id: 'log-2' }]);
    archiveExecute = jest.fn().mockResolvedValue({ affected: 1 });
    archiveQueryBuilder = {
      delete: jest.fn().mockReturnThis(),
      execute: archiveExecute,
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
    };
    const repo = {
      createQueryBuilder: jest.fn(() => queryBuilder),
      manager: { query: managerQuery },
    } as any;
    const archiveRepo = {
      createQueryBuilder: jest.fn(() => archiveQueryBuilder),
    } as any;
    const config = {
      get: jest.fn((_key: string, fallback: any) => fallback),
    } as any;
    service = new LogService(
      repo,
      archiveRepo,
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

  it('先归档再删除过期日志', async () => {
    const result = await service.cleanupExpired(180);

    expect(managerQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO sys_log_archive'),
      [expect.any(Date)],
    );
    expect(queryBuilder.where).toHaveBeenCalledWith(
      'create_time < :cutoff',
      expect.objectContaining({ cutoff: expect.any(Date) }),
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ archived: 2, deleted: 3 });
  });

  it('保留天数为 0 时不归档也不删除', async () => {
    const result = await service.cleanupExpired(0);

    expect(managerQuery).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(result).toEqual({ archived: 0, deleted: 0 });
  });

  it('归档失败时不删除原日志', async () => {
    managerQuery.mockRejectedValue(new Error('archive down'));

    await expect(service.cleanupExpired(180)).rejects.toThrow('archive down');
    expect(execute).not.toHaveBeenCalled();
  });

  it('清理超过归档保留期的归档日志', async () => {
    const result = await service.cleanupArchive(365);

    expect(archiveQueryBuilder.where).toHaveBeenCalledWith(
      'archived_at < :cutoff',
      expect.objectContaining({ cutoff: expect.any(Date) }),
    );
    expect(archiveExecute).toHaveBeenCalledTimes(1);
    expect(result.deleted).toBe(1);
  });
});
