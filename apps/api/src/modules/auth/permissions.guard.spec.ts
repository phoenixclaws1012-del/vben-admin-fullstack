import type { ExecutionContext } from '@nestjs/common';

import { ForbiddenException } from '@nestjs/common';

import { PermissionsGuard } from './permissions.guard';

/**
 * 构造一个最小可用的执行上下文，用于权限守卫单测。
 */
function createContext(user?: Record<string, any>) {
  const request: Record<string, any> = { user };
  return {
    getClass: () => PermissionsGuard,
    getHandler: () => () => undefined,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('permissions guard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let jwtGuard: { canActivate: jest.Mock };
  let menus: { codesForUser: jest.Mock };
  let guard: PermissionsGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    jwtGuard = { canActivate: jest.fn() };
    menus = { codesForUser: jest.fn().mockResolvedValue([]) };
    guard = new PermissionsGuard(
      reflector as any,
      jwtGuard as any,
      menus as any,
    );
  });

  it('未声明权限码时直接放行', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    await expect(guard.canActivate(createContext())).resolves.toBe(true);
    expect(menus.codesForUser).not.toHaveBeenCalled();
  });

  it('命中任意一个权限码时放行', async () => {
    reflector.getAllAndOverride.mockReturnValue([
      'System:User:Create',
      'System:User:Edit',
    ]);
    menus.codesForUser.mockResolvedValue(['System:User:Edit']);

    await expect(
      guard.canActivate(createContext({ roles: ['admin'] })),
    ).resolves.toBe(true);
    expect(menus.codesForUser).toHaveBeenCalledWith(['admin']);
  });

  it('缺少权限码时抛出 403', async () => {
    reflector.getAllAndOverride.mockReturnValue(['System:User:Delete']);
    menus.codesForUser.mockResolvedValue(['System:User:List']);

    await expect(
      guard.canActivate(createContext({ roles: ['user'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('守卫顺序颠倒时会补做登录校验', async () => {
    reflector.getAllAndOverride.mockReturnValue(['System:User:List']);
    const context = createContext();
    jwtGuard.canActivate.mockImplementation(async (ctx: ExecutionContext) => {
      const request = ctx.switchToHttp().getRequest();
      request.user = { roles: ['user'] };
      return true;
    });
    menus.codesForUser.mockResolvedValue(['System:User:List']);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwtGuard.canActivate).toHaveBeenCalledWith(context);
  });

  it('登录校验失败时返回 false', async () => {
    reflector.getAllAndOverride.mockReturnValue(['System:User:List']);
    jwtGuard.canActivate.mockResolvedValue(false);

    await expect(guard.canActivate(createContext())).resolves.toBe(false);
  });
});
