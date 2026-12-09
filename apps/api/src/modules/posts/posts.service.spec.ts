import { BadRequestException, NotFoundException } from '@nestjs/common';

import { PostsService } from './posts.service';

function createService() {
  const repo = {
    create: jest.fn((value) => value),
    createQueryBuilder: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
    save: jest.fn(async (value) => value),
  };
  const userRepo = {
    createQueryBuilder: jest.fn(),
    query: jest.fn(),
  };
  const deptRepo = {
    find: jest.fn(async (): Promise<any[]> => []),
  };
  const service = new PostsService(
    repo as any,
    userRepo as any,
    deptRepo as any,
  );
  return { deptRepo, repo, service, userRepo };
}

/** 列表查询构造器：所有链式方法返回自身 */
function listQueryBuilder(items: any[], total: number) {
  const qb: any = {
    addOrderBy: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    getManyAndCount: jest.fn(async () => [items, total]),
    orderBy: jest.fn(() => qb),
    skip: jest.fn(() => qb),
    take: jest.fn(() => qb),
  };
  return qb;
}

describe('postsService', () => {
  it('列表按排序返回岗位并回填在岗人数', async () => {
    const { repo, service, userRepo } = createService();
    const qb = listQueryBuilder(
      [
        { id: 'p1', code: 'architect', name: '架构师', sort: 1, status: 1 },
        { id: 'p2', code: 'pm', name: '产品经理', sort: 2, status: 1 },
      ],
      2,
    );
    repo.createQueryBuilder.mockReturnValue(qb);
    userRepo.query.mockResolvedValue([
      { count: 3, postId: 'p1' },
      // 没有用户的岗位不会出现在聚合结果里
    ]);

    const result = await service.list({
      page: '1',
      pageSize: '20',
      name: '  ',
      status: '1',
    } as any);

    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({ id: 'p1', memberCount: 3 });
    expect(result.items[1]).toMatchObject({ id: 'p2', memberCount: 0 });
    expect(qb.andWhere).toHaveBeenCalledWith('post.status = :status', {
      status: 1,
    });
    // 名称是空白字符串时不加模糊条件
    expect(qb.andWhere).not.toHaveBeenCalledWith(
      expect.stringContaining('post.name ILIKE'),
      expect.anything(),
    );
    expect(userRepo.query).toHaveBeenCalledWith(
      expect.stringContaining('jsonb_array_elements_text'),
      [['p1', 'p2']],
    );
  });

  it('页码与页大小做上下限保护', async () => {
    const { repo, service, userRepo } = createService();
    const qb = listQueryBuilder([], 0);
    repo.createQueryBuilder.mockReturnValue(qb);
    userRepo.query.mockResolvedValue([]);

    await service.list({ page: '0', pageSize: '9999' } as any);
    expect(qb.skip).toHaveBeenCalledWith(0);
    expect(qb.take).toHaveBeenCalledWith(200);
  });

  it('创建岗位时裁剪名称并拒绝重复编码', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({ id: 'p1', code: 'architect' });

    await expect(
      service.create({ code: 'architect', name: '架构师' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('创建岗位写入默认排序与启用状态', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue(null);

    const result = await service.create({
      code: ' qa ',
      name: ' 测试工程师 ',
    });

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'qa',
        name: '测试工程师',
        remark: null,
        sort: 0,
        status: 1,
      }),
    );
    expect(result.memberCount).toBe(0);
  });

  it('更新岗位时不允许改编码', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({
      code: 'architect',
      id: 'p1',
      name: '架构师',
    });

    await expect(
      service.update('p1', { code: 'arch' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('更新不存在的岗位返回 404', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue(null);
    await expect(
      service.update('missing', { name: '新名称' } as any),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('删除岗位前检查占用，有人使用则拒绝', async () => {
    const { repo, service, userRepo } = createService();
    repo.findOne.mockResolvedValue({ id: 'p1', name: '架构师' });
    const qb: any = {
      getCount: jest.fn().mockResolvedValue(2),
      where: jest.fn(() => qb),
    };
    userRepo.createQueryBuilder.mockReturnValue(qb);

    await expect(service.remove('p1')).rejects.toThrow(
      '该岗位仍有 2 个用户在使用',
    );
    expect(repo.remove).not.toHaveBeenCalled();
    expect(qb.where).toHaveBeenCalledWith(
      expect.stringContaining('post_ids @>'),
      { json: JSON.stringify(['p1']) },
    );
  });

  it('无人使用的岗位可以删除', async () => {
    const { repo, service, userRepo } = createService();
    repo.findOne.mockResolvedValue({ id: 'p1', name: '临时岗位' });
    const qb: any = {
      getCount: jest.fn().mockResolvedValue(0),
      where: jest.fn(() => qb),
    };
    userRepo.createQueryBuilder.mockReturnValue(qb);

    await service.remove('p1');
    expect(repo.remove).toHaveBeenCalledWith({ id: 'p1', name: '临时岗位' });
  });

  it('编码占用检查排除自身记录', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({ id: 'p1', code: 'architect' });

    expect(await service.codeExists('architect', 'p1')).toBe(false);
    expect(await service.codeExists('architect', 'p2')).toBe(true);
    expect(await service.codeExists('')).toBe(false);
  });

  it('下拉只返回启用岗位并保持排序', async () => {
    const { repo, service } = createService();
    repo.find.mockResolvedValue([
      { code: 'architect', id: 'p1', name: '架构师' },
    ]);

    const options = await service.options();
    expect(options).toEqual([{ code: 'architect', id: 'p1', name: '架构师' }]);
    expect(repo.find).toHaveBeenCalledWith({
      order: { createTime: 'ASC', sort: 'ASC' },
      where: { status: 1 },
    });
  });

  it('停用仍有在岗用户的岗位需要二次确认', async () => {
    const { repo, service, userRepo } = createService();
    repo.findOne.mockResolvedValue({ id: 'p1', name: '架构师', status: 1 });
    userRepo.query.mockResolvedValue([{ count: 3, postId: 'p1' }]);

    await expect(service.update('p1', { status: 0 } as any)).rejects.toThrow(
      '仍有 3 个在岗用户',
    );
    expect(repo.save).not.toHaveBeenCalled();

    await service.update('p1', { force: true, status: 0 } as any);
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1', status: 0 }),
    );
  });

  it('岗位成员清单回填部门名称并分页', async () => {
    const { deptRepo, repo, service, userRepo } = createService();
    repo.findOne.mockResolvedValue({ id: 'p1', name: '架构师' });
    const qb: any = {
      addOrderBy: jest.fn(() => qb),
      getManyAndCount: jest.fn(async () => [
        [
          {
            createTime: new Date('2026-12-01'),
            deptId: 'd1',
            id: 'u1',
            name: '张三',
            status: 1,
            username: 'zhangsan',
          },
          {
            createTime: new Date('2026-12-02'),
            deptId: null,
            id: 'u2',
            name: '李四',
            status: 0,
            username: 'lisi',
          },
        ],
        2,
      ]),
      orderBy: jest.fn(() => qb),
      skip: jest.fn(() => qb),
      take: jest.fn(() => qb),
      where: jest.fn(() => qb),
    };
    userRepo.createQueryBuilder.mockReturnValue(qb);
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }] as any);

    const result = await service.members('p1', 1, 20);

    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({
      deptName: '研发中心',
      username: 'zhangsan',
    });
    expect(result.items[1].deptName).toBeNull();
    expect(qb.where).toHaveBeenCalledWith(
      expect.stringContaining('post_ids @>'),
      { json: JSON.stringify(['p1']) },
    );
  });
});
