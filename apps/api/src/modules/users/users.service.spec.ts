import { UsersService } from './users.service';

function createService() {
  const repo = {
    createQueryBuilder: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const deptRepo = { find: jest.fn(), findOne: jest.fn() };
  const roleRepo = { find: jest.fn() };
  const postRepo = { find: jest.fn().mockResolvedValue([]) };
  const dataScope = {
    applyUserQuery: jest.fn().mockReturnValue(true),
    assertDeptAccessible: jest.fn(),
    assertUserAccessible: jest.fn(),
    canAccessUser: jest.fn().mockReturnValue(true),
    resolve: jest.fn().mockResolvedValue({ all: true }),
  };
  const configs = {
    assertPasswordStrength: jest.fn(),
    initPasswordPolicy: jest.fn().mockResolvedValue({ forceChange: true }),
    resolvePassword: jest.fn(),
  };
  const query = { decorate: jest.fn() };
  const service = new UsersService(
    repo as any,
    deptRepo as any,
    roleRepo as any,
    postRepo as any,
    dataScope as any,
    configs as any,
    query as any,
  );
  return { dataScope, deptRepo, postRepo, query, repo, roleRepo, service };
}

const operator = { id: 'u1', roles: ['super'] } as any;

describe('usersService leader dept impacts', () => {
  it('returns accessible leaders in the requested order with dept names', async () => {
    const { dataScope, deptRepo, repo, service } = createService();
    repo.find.mockResolvedValue([
      { deptId: 'd1', id: 'u1', name: 'Admin' },
      { deptId: 'd2', id: 'u2', name: 'Jack' },
      { deptId: 'd9', id: 'u3', name: 'OutOfScope' },
      { deptId: 'd1', id: 'op', name: 'Self' },
    ]);
    dataScope.resolve.mockResolvedValue({
      all: false,
      deptIds: ['d1', 'd2'],
      userId: 'op',
    });
    dataScope.canAccessUser.mockImplementation(
      (_scope: unknown, user: { id: string }) => user.id !== 'u3',
    );
    deptRepo.find.mockResolvedValue([
      { leaderId: 'u1', name: '研发中心' },
      { leaderId: 'u2', name: '前端组' },
      { leaderId: 'u2', name: '后端组' },
      { leaderId: 'u3', name: '市场部' },
      { leaderId: 'op', name: '总部' },
    ]);

    // 本人不会被批量停用，即使负责部门也不应出现在提示里
    const result = await service.leaderDeptImpacts(['u2', 'u1', 'u3', 'op'], {
      id: 'op',
      roles: ['super'],
    } as any);

    expect(result.map((item) => item.userName)).toEqual(['Jack', 'Admin']);
    expect(result[0]).toEqual({
      deptNames: ['前端组', '后端组'],
      userId: 'u2',
      userName: 'Jack',
    });
  });

  it('skips users who lead nothing and tolerates empty input', async () => {
    const { deptRepo, repo, service } = createService();
    repo.find.mockResolvedValue([{ deptId: 'd1', id: 'u1', name: 'Admin' }]);
    deptRepo.find.mockResolvedValue([]);

    await expect(service.leaderDeptImpacts([], operator)).resolves.toEqual([]);
    await expect(service.leaderDeptImpacts(['u1'], operator)).resolves.toEqual(
      [],
    );
  });
});
