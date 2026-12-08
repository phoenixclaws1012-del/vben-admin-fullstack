import type { Repository } from 'typeorm';

import { DeptEntity } from '../depts/dept.entity';
import { RoleEntity } from '../roles/role.entity';
import { DataScopeService } from './data-scope.service';

/** 构造角色 */
function role(dataScope: number, deptIds: string[] = []): RoleEntity {
  return { dataScope, deptIds } as RoleEntity;
}

/** 构造部门 */
function dept(id: string, pid: null | string = null): DeptEntity {
  return { id, pid } as DeptEntity;
}

describe('dataScopeService', () => {
  let roleFind: jest.Mock;
  let deptFind: jest.Mock;
  let service: DataScopeService;

  beforeEach(() => {
    roleFind = jest.fn().mockResolvedValue([]);
    deptFind = jest.fn().mockImplementation(({ where }: any = {}) => {
      // 按负责人查询时只返回其负责的部门（本例固定为部门 2）
      if (where?.leaderId) {
        return Promise.resolve([
          { id: '2', leaderId: where.leaderId } as DeptEntity,
        ]);
      }
      return Promise.resolve([
        dept('1'),
        dept('2', '1'),
        dept('21', '2'),
        dept('22', '21'),
        dept('3', '1'),
      ]);
    });
    service = new DataScopeService(
      { find: roleFind } as unknown as Repository<RoleEntity>,
      { find: deptFind } as unknown as Repository<DeptEntity>,
    );
  });

  it('超级管理员不受限制', async () => {
    const scope = await service.resolve({
      id: 'u1',
      roles: ['super'],
      deptId: '2',
    });
    expect(scope.all).toBe(true);
    expect(roleFind).not.toHaveBeenCalled();
  });

  it('全部数据角色直接放行', async () => {
    roleFind.mockResolvedValue([role(1)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['admin'],
      deptId: '2',
    });
    expect(scope.all).toBe(true);
  });

  it('本部门及以下包含全部下级部门', async () => {
    roleFind.mockResolvedValue([role(4)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['manager'],
      deptId: '2',
    });
    expect(scope.all).toBe(false);
    expect(scope.selfOnly).toBe(false);
    expect(scope.deptIds.toSorted()).toEqual(['2', '21', '22']);
  });

  it('本人负责的部门按负责人关系取值并包含下级', async () => {
    roleFind.mockResolvedValue([role(6)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['leader'],
      // 本人部门为 3，但只负责 2，验证按负责人关系而不是本部门取值
      deptId: '3',
    });
    expect(scope.all).toBe(false);
    expect(scope.selfOnly).toBe(false);
    expect(scope.deptIds.toSorted()).toEqual(['2', '21', '22']);
  });

  it('本人负责的部门为空时退化为仅本人', async () => {
    roleFind.mockResolvedValue([role(6)]);
    deptFind.mockImplementation(() => Promise.resolve([]));
    const scope = await service.resolve({
      id: 'u1',
      roles: ['leader'],
      deptId: '3',
    });
    expect(scope).toMatchObject({
      all: false,
      deptIds: [],
      selfOnly: true,
      userId: 'u1',
    });
  });

  it('自定义部门按配置合并', async () => {
    roleFind.mockResolvedValue([role(2, ['3', '1'])]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['manager'],
      deptId: '2',
    });
    expect(scope.deptIds.toSorted()).toEqual(['1', '3']);
  });

  it('多角色取部门范围并集，部门范围优先于仅本人', async () => {
    roleFind.mockResolvedValue([role(2, ['3']), role(3), role(5)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['a', 'b', 'c'],
      deptId: '2',
    });
    expect(scope.selfOnly).toBe(false);
    expect(scope.deptIds.toSorted()).toEqual(['2', '3']);
  });

  it('部门范围没有可用部门时退化为仅本人', async () => {
    roleFind.mockResolvedValue([role(3)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['manager'],
      deptId: null,
    });
    expect(scope).toMatchObject({
      all: false,
      deptIds: [],
      selfOnly: true,
      userId: 'u1',
    });
  });

  it('仅本人角色返回 selfOnly', async () => {
    roleFind.mockResolvedValue([role(5)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['user'],
      deptId: '2',
    });
    expect(scope).toMatchObject({
      all: false,
      deptIds: [],
      selfOnly: true,
      userId: 'u1',
    });
  });

  it('没有有效角色时无数据权限', async () => {
    const scope = await service.resolve({
      id: 'u1',
      roles: ['ghost'],
      deptId: '2',
    });
    expect(scope).toEqual({
      all: false,
      deptIds: [],
      selfOnly: false,
      userId: 'u1',
    });
  });

  it('部门范围为空时用户查询直接返回无数据', () => {
    const qb = { andWhere: jest.fn() };
    const canQuery = service.applyUserQuery(qb as any, 'user', {
      all: false,
      deptIds: [],
      selfOnly: false,
      userId: 'u1',
    });
    expect(canQuery).toBe(false);
    expect(qb.andWhere).not.toHaveBeenCalled();
  });

  it('仅本人查询按用户 ID 过滤', () => {
    const qb = { andWhere: jest.fn() };
    service.applyUserQuery(qb as any, 'user', {
      all: false,
      deptIds: [],
      selfOnly: true,
      userId: 'u1',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('user.id = :dataScopeUserId', {
      dataScopeUserId: 'u1',
    });
  });

  it('用户可访问自己，但不能访问范围外用户', async () => {
    roleFind.mockResolvedValue([role(3)]);
    const scope = await service.resolve({
      id: 'u1',
      roles: ['manager'],
      deptId: '2',
    });
    expect(service.canAccessUser(scope, { id: 'u1', deptId: '99' })).toBe(true);
    expect(service.canAccessUser(scope, { id: 'u2', deptId: '2' })).toBe(true);
    expect(service.canAccessUser(scope, { id: 'u3', deptId: '3' })).toBe(false);
  });

  it('同一请求内只解析一次数据范围', async () => {
    roleFind.mockResolvedValue([role(3)]);
    const operator = { id: 'u1', roles: ['manager'], deptId: '2' };
    const [first, second] = await DataScopeService.runWithCache(async () => {
      const a = await service.resolve(operator);
      const b = await service.resolve({ ...operator });
      return [a, b];
    });
    expect(roleFind).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  it('不同请求之间不共享缓存', async () => {
    roleFind.mockResolvedValue([role(3)]);
    const operator = { id: 'u1', roles: ['manager'], deptId: '2' };
    await DataScopeService.runWithCache(() => service.resolve(operator));
    await DataScopeService.runWithCache(() => service.resolve(operator));
    expect(roleFind).toHaveBeenCalledTimes(2);
  });

  it('解析失败不写入缓存', async () => {
    roleFind.mockRejectedValueOnce(new Error('db down'));
    roleFind.mockResolvedValue([role(3)]);
    const operator = { id: 'u1', roles: ['manager'], deptId: '2' };
    const scope = await DataScopeService.runWithCache(async () => {
      await expect(service.resolve(operator)).rejects.toThrow('db down');
      return service.resolve(operator);
    });
    expect(scope.selfOnly).toBe(false);
    expect(scope.deptIds).toEqual(['2']);
  });
});
