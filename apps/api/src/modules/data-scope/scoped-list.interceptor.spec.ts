import type { CallHandler, ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

import { InternalServerErrorException } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';

import { LIST_SCOPE_KEY } from '../../common/decorators';
import { DataScopeService } from './data-scope.service';
import { ScopedListInterceptor } from './scoped-list.interceptor';

/** 构造执行上下文 */
function context(user?: { id: string }): ExecutionContext {
  return {
    getClass: () => ({ name: 'TestController' }),
    getHandler: () => ({ name: 'list' }),
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('scopedListInterceptor', () => {
  let scopeType: string | undefined;
  let scope: { all: boolean; deptIds: string[]; selfOnly: boolean; userId: string };
  let interceptor: ScopedListInterceptor;
  let canAccessUser: jest.Mock;

  const handler = (payload: unknown): CallHandler => ({ handle: () => of(payload) });

  beforeEach(() => {
    scopeType = 'user';
    scope = { all: false, deptIds: ['d1'], selfOnly: false, userId: 'u1' };
    canAccessUser = jest.fn((_scope, user: { deptId?: null | string; id: string }) => {
      if (user.id === 'u1') return true;
      return !!user.deptId && scope.deptIds.includes(user.deptId);
    });
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === LIST_SCOPE_KEY ? scopeType : undefined,
      ),
    } as unknown as Reflector;
    const service = {
      resolve: jest.fn().mockResolvedValue(scope),
      canAccessUser,
    } as unknown as DataScopeService;
    interceptor = new ScopedListInterceptor(reflector, service);
  });

  it('全局列表不做校验', async () => {
    scopeType = 'global';
    const payload = { items: [{ deptId: 'x', id: 'u9' }], total: 1 };
    await expect(
      lastValueFrom(await interceptor.intercept(context({ id: 'u1' }), handler(payload))),
    ).resolves.toBe(payload);
  });

  it('全部数据范围直接放行', async () => {
    scope.all = true;
    const payload = { items: [{ deptId: 'x', id: 'u9' }], total: 1 };
    await expect(
      lastValueFrom(await interceptor.intercept(context({ id: 'u1' }), handler(payload))),
    ).resolves.toBe(payload);
  });

  it('范围内数据正常返回', async () => {
    const payload = { items: [{ deptId: 'd1', id: 'u2' }], total: 1 };
    await expect(
      lastValueFrom(await interceptor.intercept(context({ id: 'u1' }), handler(payload))),
    ).resolves.toBe(payload);
  });

  it('出现范围外数据时阻断响应', async () => {
    const payload = {
      items: [
        { deptId: 'd1', id: 'u2' },
        { deptId: 'd2', id: 'u3' },
      ],
      total: 2,
    };
    await expect(
      lastValueFrom(await interceptor.intercept(context({ id: 'u1' }), handler(payload))),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('没有部门字段的行不做判断', async () => {
    const payload = { items: [{ id: 'u3', name: '部门树节点' }], total: 1 };
    await expect(
      lastValueFrom(await interceptor.intercept(context({ id: 'u1' }), handler(payload))),
    ).resolves.toBe(payload);
  });
});
