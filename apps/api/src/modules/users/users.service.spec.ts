import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestException } from '@nestjs/common';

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
  const service = new UsersService(
    repo as any,
    deptRepo as any,
    roleRepo as any,
    postRepo as any,
    dataScope as any,
    configs as any,
  );
  return { dataScope, deptRepo, postRepo, repo, roleRepo, service };
}

const operator = { id: 'u1', roles: ['super'] } as any;

describe('usersService import/export', () => {
  it('exports a template with BOM and expected header', () => {
    const { service } = createService();
    const csv = service.importTemplate();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
      '登录账号,姓名,初始密码,部门名称,角色编码,岗位,性别,状态,备注',
    );
  });

  it('imports valid rows and reports each invalid row', async () => {
    const { deptRepo, roleRepo, service } = createService();
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }]);
    roleRepo.find.mockResolvedValue([{ code: 'user', status: 1 }]);
    const create = jest
      .spyOn(service, 'create')
      .mockResolvedValue({ id: 'new' } as any);

    const csv = [
      '登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注',
      'zhangsan,张三,Abc12345,研发中心,user,男,启用,"备注,含逗号"',
      'weak,弱密码,123,研发中心,user,男,启用,',
      'nodept,错部门,Abc12345,不存在部门,user,女,禁用,',
      ',无账号,Abc12345,研发中心,user,男,启用,',
    ].join('\r\n');

    const result = await service.importCsv(Buffer.from(csv), operator);

    expect(result).toMatchObject({ total: 4, success: 1, failed: 3 });
    expect(result.errors.map((item) => item.row)).toEqual([3, 4, 5]);
    expect(result.errors[0].message).toContain('密码至少 8 位');
    expect(result.errors[1].message).toBe('部门不存在：不存在部门');
    expect(result.errors[2].message).toBe('登录账号不能为空');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      username: 'zhangsan',
      deptId: 'd1',
      roles: ['user'],
      gender: 1,
      status: 1,
      remark: '备注,含逗号',
    });
  });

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

  it('rejects a file whose header is not the template header', async () => {
    const { service } = createService();
    await expect(
      service.importCsv(Buffer.from('账号,姓名\r\na,b'), operator),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a csv file with more than 200 data rows before full parse', async () => {
    const { repo, service } = createService();
    const dir = await mkdtemp(join(tmpdir(), 'vben-user-'));
    const path = join(dir, 'oversized.csv');
    try {
      const lines = [
        '登录账号,姓名,初始密码,部门名称,角色编码,岗位,性别,状态,备注',
      ];
      for (let index = 0; index < 201; index += 1) {
        lines.push(`user${index},用户${index},Abc12345,,,,启用,`);
      }
      await writeFile(path, lines.join('\r\n'), 'utf8');
      await expect(service.importCsvFile(path, operator)).rejects.toThrow(
        '单次最多导入 200 条用户',
      );
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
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

  it('imports post column by code or name and rejects unknown posts', async () => {
    const { deptRepo, postRepo, roleRepo, service } = createService();
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }]);
    roleRepo.find.mockResolvedValue([{ code: 'user', status: 1 }]);
    postRepo.find.mockResolvedValue([
      { code: 'frontend', id: 'p1', name: '前端开发', status: 1 },
      { code: 'pm', id: 'p2', name: '产品经理', status: 1 },
    ]);
    const create = jest
      .spyOn(service, 'create')
      .mockResolvedValue({ id: 'new' } as any);

    const csv = [
      '登录账号,姓名,初始密码,部门名称,角色编码,岗位,性别,状态,备注',
      'zhangsan,张三,Abc12345,研发中心,user,"frontend、产品经理",男,启用,',
      'lisi,李四,Abc12345,研发中心,user,不存在的岗位,女,启用,',
    ].join('\r\n');

    const result = await service.importCsv(Buffer.from(csv), operator);

    expect(result).toMatchObject({ total: 2, success: 1, failed: 1 });
    expect(create.mock.calls[0][0]).toMatchObject({
      postIds: ['p1', 'p2'],
      username: 'zhangsan',
    });
    expect(result.errors[0].message).toContain('岗位不存在');
  });

  it('batch sets posts for accessible users and clears with empty list', async () => {
    const { dataScope, postRepo, repo, service } = createService();
    postRepo.find.mockResolvedValue([]);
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
