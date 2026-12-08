import { BadRequestException } from '@nestjs/common';

import { RolesService } from './roles.service';

describe('roles service', () => {
  let deptRepo: Record<string, jest.Mock>;
  let menuRepo: Record<string, jest.Mock>;
  let scopeLogRepo: Record<string, jest.Mock>;
  let repo: {
    create: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
  };
  let service: RolesService;
  let userRepo: Record<string, jest.Mock>;

  beforeEach(() => {
    repo = {
      create: jest.fn((data) => data),
      findOne: jest.fn(),
      save: jest.fn(async (data) => ({ id: 'new-role', ...data })),
    };
    userRepo = { query: jest.fn(), find: jest.fn() };
    deptRepo = { count: jest.fn() };
    menuRepo = { find: jest.fn() };
    scopeLogRepo = { find: jest.fn(), save: jest.fn(async (data) => data) };
    service = new RolesService(
      repo as any,
      userRepo as any,
      deptRepo as any,
      menuRepo as any,
      scopeLogRepo as any,
      {} as any,
    );
  });

  it('复制角色时生成新编码、复制权限并默认禁用', async () => {
    repo.findOne
      .mockResolvedValueOnce({
        id: 'r1',
        code: 'admin',
        name: '管理员',
        status: 1,
        remark: '原角色',
        permissions: ['1', '2'],
        dataScope: 2,
        deptIds: ['d1'],
      })
      .mockResolvedValueOnce(null);

    const result = await service.copy('r1');

    expect(result.code).toBe('admin_copy');
    expect(result.name).toBe('管理员 副本');
    expect(result.status).toBe(0);
    expect(result.permissions).toEqual(['1', '2']);
    expect(result.deptIds).toEqual(['d1']);
  });

  it('内置超级管理员角色不允许复制', async () => {
    repo.findOne.mockResolvedValueOnce({ id: 'r1', code: 'super' });

    await expect(service.copy('r1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('角色副本编码重复时自动追加序号', async () => {
    repo.findOne
      .mockResolvedValueOnce({
        id: 'r1',
        code: 'admin',
        name: '管理员',
        permissions: [],
        dataScope: 5,
        deptIds: [],
      })
      .mockResolvedValueOnce({ id: 'r2' })
      .mockResolvedValueOnce(null);

    const result = await service.copy('r1');

    expect(result.code).toBe('admin_copy2');
  });
});

describe('roles service scope log', () => {
  it('数据范围变化时写入审计，未变化不写', async () => {
    const role = {
      code: 'ops',
      dataScope: 5,
      deptIds: [],
      id: 'r1',
      name: '运维',
      permissions: [],
      status: 1,
    };
    const repo = {
      findOne: jest.fn().mockResolvedValue(role),
      save: jest.fn(async (data) => data),
    };
    const scopeLogRepo = {
      create: jest.fn((data) => data),
      find: jest.fn(),
      save: jest.fn(async (data) => data),
    };
    const service = new RolesService(
      repo as any,
      { query: jest.fn() } as any,
      { count: jest.fn() } as any,
      { find: jest.fn() } as any,
      scopeLogRepo as any,
      {} as any,
    );
    const operator = { id: 'u1', name: '小叶', roles: ['super'] } as any;

    await service.update('r1', { dataScope: 4 } as any, operator);
    expect(scopeLogRepo.save).toHaveBeenCalledTimes(1);
    const saved = scopeLogRepo.save.mock.calls[0]?.[0];
    expect(saved.oldScope).toBe(5);
    expect(saved.newScope).toBe(4);
    expect(saved.operatorName).toBe('小叶');

    scopeLogRepo.save.mockClear();
    await service.update('r1', { dataScope: 4 } as any, operator);
    expect(scopeLogRepo.save).not.toHaveBeenCalled();
  });
});
