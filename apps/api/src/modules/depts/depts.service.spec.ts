import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { DeptsService } from './depts.service';

function createService() {
  const manager = {
    delete: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    getRepository: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 0 }),
  };
  manager.getRepository.mockImplementation(() => ({ find: manager.find }));
  const repo = {
    find: jest.fn(),
    findOne: jest.fn(),
    manager: {
      transaction: jest.fn(async (cb: (m: typeof manager) => unknown) =>
        cb(manager),
      ),
    },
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
  return { dataScope, leaderLogRepo, manager, repo, service, userRepo };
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

describe('deptsService merge', () => {
  it('moves users, children and role references then deletes the source', async () => {
    const { manager, repo, service } = createService();
    repo.findOne.mockImplementation(async ({ where }: any) => ({
      id: where.id,
      leaderId: where.id === 'd1' ? 'leader1' : null,
      pid: null,
    }));
    repo.find.mockResolvedValue([
      { id: 'd1', pid: null },
      { id: 'd2', pid: null },
    ]);
    manager.find.mockResolvedValue([
      { deptIds: ['d1', 'd3'], id: 'r1' },
      { deptIds: ['d9'], id: 'r2' },
    ]);

    const result = await service.merge('d1', 'd2', operator);

    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { deptId: 'd1' },
      { deptId: 'd2' },
    );
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { pid: 'd1' },
      { pid: 'd2' },
    );
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), 'r1', {
      deptIds: ['d2', 'd3'],
    });
    expect(manager.delete).toHaveBeenCalled();
    expect(result).toMatchObject({ roles: 1 });
  });

  it('rejects merging a department into itself', async () => {
    const { service } = createService();
    await expect(service.merge('d1', 'd1', operator)).rejects.toThrow(
      '不能把部门合并到自身',
    );
  });

  it('rejects a missing department and a descendant target', async () => {
    const { repo, service } = createService();
    repo.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'd2' });
    await expect(service.merge('d1', 'd2', operator)).rejects.toThrow(
      NotFoundException,
    );

    repo.findOne.mockImplementation(async ({ where }: any) => ({
      id: where.id,
      pid: where.id === 'd2' ? 'd1' : null,
    }));
    repo.find.mockResolvedValue([
      { id: 'd1', pid: null },
      { id: 'd2', pid: 'd1' },
    ]);
    await expect(service.merge('d1', 'd2', operator)).rejects.toThrow(
      '不能合并到自己的下级部门',
    );
  });
});
