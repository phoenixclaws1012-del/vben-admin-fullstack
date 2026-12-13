import { UsersBatchService } from './users-batch.service';

function createService() {
  const repo = { find: jest.fn(), remove: jest.fn(), update: jest.fn() };
  const deptRepo = { find: jest.fn(), findOne: jest.fn() };
  const dataScope = {
    assertDeptAccessible: jest.fn(),
    assertUserAccessible: jest.fn(),
    resolve: jest.fn().mockResolvedValue({ all: true }),
  };
  const users = {
    leaderDeptMap: jest.fn().mockResolvedValue(new Map()),
    resolvePostIds: jest.fn().mockResolvedValue([]),
  };
  const service = new UsersBatchService(
    repo as any,
    deptRepo as any,
    dataScope as any,
    users as any,
  );
  return { dataScope, deptRepo, repo, service, users };
}

const operator = { id: 'u1', roles: ['super'] } as any;

describe('usersBatchService', () => {
  it('batch sets posts for accessible users and clears with empty list', async () => {
    const { dataScope, repo, service } = createService();
    repo.find.mockResolvedValue([
      { id: 'u1', postIds: [] },
      { id: 'u2', postIds: ['old'] },
    ]);
    dataScope.assertUserAccessible
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new Error('无权访问');
      });

    const cleared = await service.batchUpdatePosts(['u1', 'u2'], [], operator);

    expect(cleared).toMatchObject({ failed: 1, success: 1, total: 2 });
    expect(repo.update).toHaveBeenCalledWith('u1', { postIds: [] });
    expect(cleared.errors[0].message).toBe('无权访问');
  });

  it('batch moves accessible users to an enabled target dept', async () => {
    const { dataScope, deptRepo, repo, service } = createService();
    deptRepo.findOne.mockResolvedValue({ id: 'd2', status: 1 });
    repo.find.mockResolvedValue([
      { deptId: 'd1', id: 'u1' },
      { deptId: 'd2', id: 'u2' },
      { deptId: 'd9', id: 'u3' },
    ]);
    dataScope.assertUserAccessible.mockImplementation(
      (_scope: unknown, user: { id: string }) => {
        if (user.id === 'u3') throw new Error('无权操作该用户');
      },
    );

    const result = await service.batchUpdateDept(
      ['u1', 'u2', 'u3', 'missing'],
      'd2',
      operator,
    );

    expect(result).toMatchObject({ failed: 2, success: 2, total: 4 });
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect(repo.update).toHaveBeenCalledWith('u1', { deptId: 'd2' });
    expect(deptRepo.findOne).toHaveBeenCalledWith({ where: { id: 'd2' } });
  });

  it('rejects a missing or disabled target dept', async () => {
    const { deptRepo, service } = createService();
    deptRepo.findOne.mockResolvedValueOnce(null);
    await expect(
      service.batchUpdateDept(['u1'], 'd2', operator),
    ).rejects.toThrow('目标部门不存在');

    deptRepo.findOne.mockResolvedValueOnce({ id: 'd2', status: 0 });
    await expect(
      service.batchUpdateDept(['u1'], 'd2', operator),
    ).rejects.toThrow('目标部门已停用');
  });
});
