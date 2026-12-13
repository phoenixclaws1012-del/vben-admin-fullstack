import { UsersExportService } from './users-export.service';
import { UsersQueryService } from './users-query.service';

function createService() {
  const repo = { createQueryBuilder: jest.fn() };
  const deptRepo = { find: jest.fn() };
  const roleRepo = { find: jest.fn() };
  const postRepo = { find: jest.fn().mockResolvedValue([]) };
  const dataScope = {
    applyUserQuery: jest.fn().mockReturnValue(true),
    resolve: jest.fn().mockResolvedValue({ all: true }),
  };
  const query = new UsersQueryService(
    repo as any,
    deptRepo as any,
    roleRepo as any,
    postRepo as any,
    dataScope as any,
  );
  const service = new UsersExportService(query);
  return { dataScope, deptRepo, postRepo, repo, roleRepo, service };
}

const operator = { id: 'u1', roles: ['super'] } as any;

describe('usersExportService', () => {
  it('exports users in batches with header only in the first chunk', async () => {
    const { deptRepo, repo, roleRepo, service } = createService();
    const items = Array.from({ length: 5 }, (_, index) => ({
      id: `u${index}`,
      username: `user${index}`,
      name: `用户${index}`,
      gender: 1,
      status: 1,
      deptId: 'd1',
      roles: ['user'],
      remark: '',
      createTime: new Date('2026-12-07T10:00:00+08:00'),
    }));
    const base: any = {
      addOrderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      clone: jest.fn(() => {
        const page: any = {
          limit: 0,
          offset: 0,
          getMany: jest.fn(async () =>
            items.slice(page.offset, page.offset + page.limit),
          ),
          skip: jest.fn((value: number) => {
            page.offset = value;
            return page;
          }),
          take: jest.fn((value: number) => {
            page.limit = value;
            return page;
          }),
        };
        return page;
      }),
    };
    repo.createQueryBuilder.mockReturnValue(base);
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }]);
    roleRepo.find.mockResolvedValue([{ code: 'user', name: '普通用户' }]);

    const chunks: string[][][] = [];
    for await (const batch of service.exportBatches({}, operator, 2)) {
      chunks.push(batch as string[][]);
    }

    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(3);
    expect(chunks[0][0][0]).toBe('用户ID');
    expect(chunks[1]).toHaveLength(2);
    expect(chunks[1][0][0]).toBe('u2');
    expect(chunks[2]).toHaveLength(1);
    expect(chunks[2][0][0]).toBe('u4');
  });

  it('exports one column per header cell and keeps status/dept aligned', async () => {
    const { dataScope, deptRepo, repo, roleRepo, service } = createService();
    const qb = {
      addOrderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      clone: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          id: 'u1',
          username: 'zhangsan',
          name: '张三',
          gender: 1,
          status: 1,
          deptId: 'd1',
          roles: ['user'],
          remark: '备注',
          createTime: new Date('2026-12-07T10:00:00+08:00'),
        },
      ]),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
    };
    repo.createQueryBuilder.mockReturnValue(qb);
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }]);
    roleRepo.find.mockResolvedValue([{ code: 'user', name: '普通用户' }]);

    const csv = await service.exportCsv({}, operator);
    const lines = csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(dataScope.applyUserQuery).toHaveBeenCalled();
    expect(lines[0].split(',')).toHaveLength(10);
    expect(lines[0]).toContain('岗位');
    expect(lines[1].split(',')).toEqual([
      'u1',
      'zhangsan',
      '张三',
      '男',
      '启用',
      '研发中心',
      '普通用户',
      '',
      '备注',
      '2026-12-07 10:00:00',
    ]);
  });
});
