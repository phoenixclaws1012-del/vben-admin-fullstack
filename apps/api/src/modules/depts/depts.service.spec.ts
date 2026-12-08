import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { DeptsService } from './depts.service';

function createService() {
  const repo = {
    findOne: jest.fn(),
    save: jest.fn(async (entity: any) => entity),
  };
  const userRepo = {
    count: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn().mockResolvedValue({ id: 'u2', status: 1 }),
  };
  const leaderLogRepo = { find: jest.fn(), insert: jest.fn() };
  const dataScope = {
    assertDeptAccessible: jest.fn(),
    resolve: jest.fn().mockResolvedValue({ all: true }),
  };
  const service = new DeptsService(
    repo as any,
    userRepo as any,
    leaderLogRepo as any,
    dataScope as any,
  );
  return { dataScope, leaderLogRepo, repo, service, userRepo };
}

const operator = {
  deptId: 'd1',
  id: 'u9',
  name: '小叶',
  roles: ['super'],
  username: 'vben',
} as any;

describe('deptsService leader change log', () => {
  it('records old and new leader when the leader changes', async () => {
    const { leaderLogRepo, repo, service, userRepo } = createService();
    repo.findOne.mockResolvedValue({
      id: 'd2',
      leaderId: 'u1',
      name: '产品设计部',
    });
    userRepo.find.mockResolvedValue([
      { id: 'u1', name: '何欣' },
      { id: 'u2', name: 'Jack' },
    ]);

    await service.update('d2', { leaderId: 'u2' }, operator);

    expect(leaderLogRepo.insert).toHaveBeenCalledWith({
      deptId: 'd2',
      deptName: '产品设计部',
      newLeaderId: 'u2',
      newLeaderName: 'Jack',
      oldLeaderId: 'u1',
      oldLeaderName: '何欣',
      operatorId: 'u9',
      operatorName: '小叶',
    });
  });

  it('skips logging when the leader is unchanged', async () => {
    const { leaderLogRepo, repo, service } = createService();
    repo.findOne.mockResolvedValue({
      id: 'd2',
      leaderId: 'u1',
      name: '产品设计部',
    });

    await service.update('d2', { remark: '只改备注' }, operator);

    expect(leaderLogRepo.insert).not.toHaveBeenCalled();
  });

  it('records unbinding with an empty new leader', async () => {
    const { leaderLogRepo, repo, service, userRepo } = createService();
    repo.findOne.mockResolvedValue({
      id: 'd2',
      leaderId: 'u1',
      name: '产品设计部',
    });
    userRepo.find.mockResolvedValue([{ id: 'u1', name: '何欣' }]);

    await service.update('d2', { leaderId: null }, operator);

    expect(leaderLogRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        newLeaderId: null,
        newLeaderName: null,
        oldLeaderName: '何欣',
      }),
    );
  });

  it('rejects reading logs outside the data scope', async () => {
    const { dataScope, repo, service } = createService();
    repo.findOne.mockResolvedValue({ id: 'd2', name: '产品设计部' });
    dataScope.resolve.mockResolvedValue({ all: false, deptIds: ['d1'] });
    dataScope.assertDeptAccessible.mockImplementation(() => {
      throw new ForbiddenException('无权操作该部门');
    });

    await expect(service.leaderLogs('d2', operator)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('throws when the department does not exist', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue(null);

    await expect(
      service.leaderLogs('missing', operator),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
