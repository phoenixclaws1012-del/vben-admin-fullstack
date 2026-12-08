import { MenuService } from './menu.service';

describe('menu service remove', () => {
  let repo: {
    delete: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let roleRepo: { find: jest.Mock; save: jest.Mock };
  let redis: { del: jest.Mock };
  let service: MenuService;

  beforeEach(() => {
    repo = {
      delete: jest.fn().mockResolvedValue({ affected: 3 }),
      find: jest.fn().mockResolvedValue([
        { id: 'm1', pid: null },
        { id: 'm2', pid: 'm1' },
        { id: 'm3', pid: 'm2' },
        { id: 'm9', pid: 'root' },
      ]),
      findOne: jest.fn().mockResolvedValue({ id: 'm1' }),
    };
    roleRepo = { find: jest.fn(), save: jest.fn().mockResolvedValue([]) };
    redis = { del: jest.fn().mockResolvedValue(1) };
    service = new MenuService(repo as any, roleRepo as any, redis as any);
  });

  it('删除菜单及其子级，并清理角色权限残留', async () => {
    roleRepo.find.mockResolvedValue([
      { code: 'admin', permissions: ['m1', 'm2', 'x'] },
      { code: 'super', permissions: ['*'] },
      { code: 'user', permissions: ['y'] },
    ]);

    await service.remove('m1');

    const deleteArg = repo.delete.mock.calls[0]?.[0];
    expect(deleteArg.id._value).toEqual(['m1', 'm2', 'm3']);
    expect(roleRepo.save).toHaveBeenCalledTimes(1);
    const saved = roleRepo.save.mock.calls[0]?.[0];
    expect(saved).toHaveLength(1);
    expect(saved[0].code).toBe('admin');
    expect(saved[0].permissions).toEqual(['x']);
    expect(redis.del).toHaveBeenCalledWith('cache:menu:all');
  });

  it('角色权限未受影响时不写库', async () => {
    roleRepo.find.mockResolvedValue([
      { code: 'admin', permissions: ['x'] },
      { code: 'super', permissions: ['*'] },
    ]);

    await service.remove('m1');

    expect(roleRepo.save).not.toHaveBeenCalled();
  });
});

describe('menu service impact', () => {
  const rows = [
    {
      authCode: 'System:Menu:List',
      id: 'm1',
      meta: { title: '系统管理' },
      name: 'System',
      pid: null,
      type: 'catalog',
    },
    {
      authCode: 'System:User:List',
      id: 'm2',
      meta: { title: '用户管理' },
      name: 'SystemUser',
      pid: 'm1',
      type: 'menu',
    },
    {
      authCode: 'System:User:Create',
      id: 'm3',
      meta: {},
      name: 'SystemUserCreate',
      pid: 'm2',
      type: 'button',
    },
    {
      authCode: 'System:Role:List',
      id: 'm9',
      meta: {},
      name: 'SystemRole',
      pid: null,
      type: 'menu',
    },
  ];

  /** 构造带用户仓储的服务实例 */
  function createService() {
    const repo = { find: jest.fn().mockResolvedValue(rows) };
    const roleRepo = {
      find: jest.fn().mockResolvedValue([
        {
          code: 'admin',
          id: 'r1',
          name: '管理员',
          permissions: ['m1'],
          status: 1,
        },
        { code: 'ops', id: 'r2', name: '运维', permissions: ['m3'], status: 1 },
        {
          code: 'user',
          id: 'r3',
          name: '普通用户',
          permissions: ['m9'],
          status: 1,
        },
        {
          code: 'super',
          id: 'r4',
          name: '超级管理员',
          permissions: ['*'],
          status: 1,
        },
      ]),
    };
    const redis = { del: jest.fn(), getJson: jest.fn(), setJson: jest.fn() };
    const userRepo = {
      query: jest
        .fn()
        .mockResolvedValueOnce([
          { count: 2, roleCode: 'admin' },
          { count: 1, roleCode: 'ops' },
          { count: 9, roleCode: 'super' },
        ])
        .mockResolvedValueOnce([{ count: 10 }]),
    };
    return new MenuService(
      repo as any,
      roleRepo as any,
      redis as any,
      userRepo as any,
    );
  }

  it('汇总下级菜单、受影响角色与去重用户数', async () => {
    const impact = await createService().impact('m1');

    expect(impact.descendants.map((item) => item.id).toSorted()).toEqual([
      'm2',
      'm3',
    ]);
    expect(impact.roles.map((role) => role.code).toSorted()).toEqual([
      'admin',
      'ops',
      'super',
    ]);
    expect(impact.roles.find((role) => role.code === 'super')?.reason).toBe(
      'super',
    );
    expect(impact.roles.find((role) => role.code === 'ops')?.memberCount).toBe(
      1,
    );
    expect(impact.userCount).toBe(10);
    expect(impact.permissionCodes).toContain('System:User:Create');
  });

  it('菜单不存在时抛 404', async () => {
    await expect(createService().impact('missing')).rejects.toThrow(
      '菜单不存在',
    );
  });
});

describe('menu service trash', () => {
  const rows = [
    {
      authCode: null,
      id: 'm1',
      meta: { title: '测试目录' },
      name: 'Test',
      pid: null,
      type: 'catalog',
    },
    {
      authCode: 'Test:Child:List',
      id: 'm2',
      meta: { title: '子菜单' },
      name: 'TestChild',
      pid: 'm1',
      type: 'menu',
    },
  ];

  /** 构造带回收站仓储的服务实例 */
  function createService() {
    const repo = {
      create: jest.fn((data) => data),
      delete: jest.fn().mockResolvedValue({ affected: 2 }),
      find: jest.fn().mockResolvedValue(rows),
      findOne: jest.fn().mockResolvedValue(rows[0]),
      save: jest.fn(async (data) => data),
    };
    const roleRepo = {
      find: jest.fn().mockResolvedValue([
        { code: 'admin', id: 'r1', permissions: ['m1', 'm2', 'x'] },
        { code: 'super', id: 'r2', permissions: ['*'] },
      ]),
      findOne: jest.fn().mockResolvedValue({
        code: 'admin',
        id: 'r1',
        permissions: ['x'],
      }),
      save: jest.fn(async (data) => data),
    };
    const trashRepo = {
      create: jest.fn((data) => data),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue({
        id: 't1',
        menus: rows.map(({ ...rest }) => rest),
        rolePermissions: [{ permissions: ['m1', 'm2'], roleId: 'r1' }],
      }),
      save: jest.fn(async (data) => data),
    };
    const redis = { del: jest.fn() };
    const service = new MenuService(
      repo as any,
      roleRepo as any,
      redis as any,
      { query: jest.fn() } as any,
      trashRepo as any,
    );
    return { repo, roleRepo, service, trashRepo };
  }

  it('删除前写入回收站，快照包含整棵子树与角色权限', async () => {
    const { service, trashRepo } = createService();
    await service.remove('m1', { id: 'u1', name: '小叶' } as any);

    expect(trashRepo.save).toHaveBeenCalledTimes(1);
    const entry = trashRepo.save.mock.calls[0]?.[0];
    expect(entry.rootName).toBe('测试目录');
    expect(entry.menus.map((item: any) => item.id).toSorted()).toEqual([
      'm1',
      'm2',
    ]);
    expect(entry.rolePermissions).toEqual([
      { permissions: ['m1', 'm2'], roleId: 'r1' },
    ]);
  });

  it('恢复时补回菜单并合并角色权限', async () => {
    const { roleRepo, service, trashRepo } = createService();
    // 恢复前菜单已被删除
    (service as any).repo.find = jest.fn().mockResolvedValue([]);

    const result = await service.restore('t1');

    expect(result.restored).toBe(2);
    expect(roleRepo.save).toHaveBeenCalledTimes(1);
    expect(roleRepo.save.mock.calls[0]?.[0].permissions.toSorted()).toEqual([
      'm1',
      'm2',
      'x',
    ]);
    expect(trashRepo.delete).toHaveBeenCalledWith({ id: 't1' });
  });
});
