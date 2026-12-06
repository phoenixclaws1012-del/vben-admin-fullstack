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
