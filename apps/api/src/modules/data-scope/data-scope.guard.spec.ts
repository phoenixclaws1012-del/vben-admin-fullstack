import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

import { ForbiddenException } from '@nestjs/common';

import { DataScopeGuard } from './data-scope.guard';
import { DataScopeService } from './data-scope.service';

/** 构造执行上下文 */
function context(user?: { id: string }): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('dataScopeGuard', () => {
  let required: boolean;
  let assertGlobalConfigAccess: jest.Mock;
  let guard: DataScopeGuard;

  beforeEach(() => {
    required = true;
    assertGlobalConfigAccess = jest.fn().mockResolvedValue(undefined);
    const reflector = {
      getAllAndOverride: jest.fn(() => required),
    } as unknown as Reflector;
    const service = {
      assertGlobalConfigAccess,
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
});
