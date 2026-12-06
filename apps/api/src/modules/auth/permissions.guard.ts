import type { AuthUser } from '../../common/current-user.decorator';

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PERMISSIONS_KEY } from '../../common/decorators';
import { MenuService } from '../menu/menu.service';
import { JwtAuthGuard } from './auth.guard';

/**
 * 权限守卫：在登录校验之后，按接口声明的权限码校验当前用户是否有权访问。
 *
 * - 未声明 `@Permissions()` 的接口直接放行（仅要求登录）；
 * - 多个权限码之间为“或”关系，命中任意一个即可；
 * - 超级管理员由 `MenuService.codesForUser` 返回全部权限码，天然通过。
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtGuard: JwtAuthGuard,
    private readonly menus: MenuService,
  ) {}

  /**
   * 判断当前请求是否拥有接口要求的权限码。
   *
   * @param context 执行上下文
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;

    const request = context.switchToHttp().getRequest();
    // 兼容守卫注册顺序：如果登录守卫尚未执行，这里补做一次登录校验
    if (!request.user) {
      const authenticated = await this.jwtGuard.canActivate(context);
      if (!authenticated) return false;
    }

    const user = request.user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException('Unauthorized Exception');

    const codes = await this.menus.codesForUser(user.roles ?? []);
    const allowed = required.some((code) => codes.includes(code));
    if (!allowed) {
      throw new ForbiddenException('没有该操作的权限');
    }
    return true;
  }
}
