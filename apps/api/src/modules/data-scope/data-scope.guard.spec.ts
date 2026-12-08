import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

import { ForbiddenException } from '@nestjs/common';

import { DataScopeGuard } from './data-scope.guard';
import { DataScopeService } from './data-scope.service';
import { GLOBAL_SCOPE_KEY } from './require-global-scope.decorator';

/** 构造执行上下文 */
function context(
  user?: { id: string },
  request: Record<string, unknown> = {},
): ExecutionContext {
  return {
    getClass: () => undefined,
    getHandler: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user, ...request }) }),
  } as unknown as ExecutionContext;
}

describe('dataScopeGuard', () => {
  let required: boolean;
  let deptParam: string | undefined;
  let assertDeptAccessible: jest.Mock;
  let assertGlobalConfigAccess: jest.Mock;
  let guard: DataScopeGuard;

  beforeEach(() => {
    required = true;
    deptParam = undefined;
    assertGlobalConfigAccess = jest.fn().mockResolvedValue(undefined);
    assertDeptAccessible = jest.fn();
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === GLOBAL_SCOPE_KEY ? required : deptParam,
      ),
    } as unknown as Reflector;
    const service = {
      assertDeptAccessible,
      assertGlobalConfigAccess,
      resolve: jest.fn().mockResolvedValue({ all: false, deptIds: ['d1'] }),
    } as unknown as DataScopeService;
    guard = new DataScopeGuard(reflector, service);
  });

  it('未标记的接口直接放行', async () => {
    required = false;
    await expect(guard.canActivate(context({ id: 'u1' }))).resolves.toBe(true);
    expect(assertGlobalConfigAccess).not.toHaveBeenCalled();
  });

  it('标记接口校验全部数据范围', async () => {
    await expect(guard.canActivate(context({ id: 'u1' }))).resolves.toBe(true);
    expect(assertGlobalConfigAccess).toHaveBeenCalledWith({ id: 'u1' });
  });

  it('数据范围不足时抛出 403', async () => {
    assertGlobalConfigAccess.mockRejectedValue(
      new ForbiddenException('无权限'),
    );
    await expect(guard.canActivate(context({ id: 'u1' }))).rejects.toThrow(
      '无权限',
    );
  });

  it('无登录用户时放行，由认证守卫负责', async () => {
    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(assertGlobalConfigAccess).not.toHaveBeenCalled();
  });

  it('部门参数在范围内时放行', async () => {
    required = false;
    deptParam = 'id';
    await expect(
      guard.canActivate(context({ id: 'u1' }, { params: { id: 'd1' } })),
    ).resolves.toBe(true);
    expect(assertDeptAccessible).toHaveBeenCalledWith(
      { all: false, deptIds: ['d1'] },
      'd1',
    );
  });

  it('部门参数越权时抛出 403', async () => {
    required = false;
    deptParam = 'id';
    assertDeptAccessible.mockImplementation(() => {
      throw new ForbiddenException('无权访问该部门');
    });
    await expect(
      guard.canActivate(context({ id: 'u1' }, { params: { id: 'd9' } })),
    ).rejects.toThrow('无权访问该部门');
  });

  it('参数缺失时交由业务层处理', async () => {
    required = false;
    deptParam = 'id';
    await expect(
      guard.canActivate(context({ id: 'u1' }, { params: {} })),
    ).resolves.toBe(true);
    expect(assertDeptAccessible).not.toHaveBeenCalled();
  });

  it('部门参数也可从请求体读取', async () => {
    required = false;
    deptParam = 'deptId';
    await expect(
      guard.canActivate(context({ id: 'u1' }, { body: { deptId: 'd1' } })),
    ).resolves.toBe(true);
    expect(assertDeptAccessible).toHaveBeenCalled();
  });
});
