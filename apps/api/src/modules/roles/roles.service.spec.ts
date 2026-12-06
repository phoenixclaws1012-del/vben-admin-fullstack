import { BadRequestException } from '@nestjs/common';

import { RolesService } from './roles.service';

describe('roles service', () => {
  let deptRepo: Record<string, jest.Mock>;
  let menuRepo: Record<string, jest.Mock>;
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
    service = new RolesService(
      repo as any,
      userRepo as any,
      deptRepo as any,
      menuRepo as any,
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
