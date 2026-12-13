import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestException } from '@nestjs/common';

import { UsersImportService } from './users-import.service';

function createService() {
  const deptRepo = { find: jest.fn() };
  const roleRepo = { find: jest.fn() };
  const postRepo = { find: jest.fn().mockResolvedValue([]) };
  const users = { create: jest.fn() };
  const service = new UsersImportService(
    deptRepo as any,
    roleRepo as any,
    postRepo as any,
    users as any,
  );
  return { deptRepo, postRepo, roleRepo, service, users };
}

const operator = { id: 'u1', roles: ['super'] } as any;

describe('usersImportService', () => {
  it('exports a template with BOM and expected header', () => {
    const { service } = createService();
    const csv = service.importTemplate();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
      '登录账号,姓名,初始密码,部门名称,角色编码,岗位,性别,状态,备注',
    );
  });

  it('imports valid rows and reports each invalid row', async () => {
    const { deptRepo, roleRepo, service, users } = createService();
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }]);
    roleRepo.find.mockResolvedValue([{ code: 'user', status: 1 }]);
    const create = users.create.mockResolvedValue({ id: 'new' } as any);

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

  it('rejects a file whose header is not the template header', async () => {
    const { service } = createService();
    await expect(
      service.importCsv(Buffer.from('账号,姓名\r\na,b'), operator),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a csv file with more than 200 data rows before full parse', async () => {
    const { service, users } = createService();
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
      expect(users.create).not.toHaveBeenCalled();
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it('imports post column by code or name and rejects unknown posts', async () => {
    const { deptRepo, postRepo, roleRepo, service, users } = createService();
    deptRepo.find.mockResolvedValue([{ id: 'd1', name: '研发中心' }]);
    roleRepo.find.mockResolvedValue([{ code: 'user', status: 1 }]);
    postRepo.find.mockResolvedValue([
      { code: 'frontend', id: 'p1', name: '前端开发', status: 1 },
      { code: 'pm', id: 'p2', name: '产品经理', status: 1 },
    ]);
    users.create.mockResolvedValue({ id: 'new' } as any);

    const csv = [
      '登录账号,姓名,初始密码,部门名称,角色编码,岗位,性别,状态,备注',
      'zhangsan,张三,Abc12345,研发中心,user,"frontend、产品经理",男,启用,',
      'lisi,李四,Abc12345,研发中心,user,不存在的岗位,女,启用,',
    ].join('\r\n');

    const result = await service.importCsv(Buffer.from(csv), operator);

    expect(result).toMatchObject({ total: 2, success: 1, failed: 1 });
    expect(users.create.mock.calls[0][0]).toMatchObject({
      postIds: ['p1', 'p2'],
      username: 'zhangsan',
    });
    expect(result.errors[0].message).toContain('岗位不存在');
  });
});
