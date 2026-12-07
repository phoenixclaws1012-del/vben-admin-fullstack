import type { CanActivate, ExecutionContext } from '@nestjs/common';

import type { AuthUser } from '../../common/current-user.decorator';

import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { DataScopeService } from './data-scope.service';
import { GLOBAL_SCOPE_KEY } from './require-global-scope.decorator';

/**
 * 数据范围守卫。
 *
 * 读取 `@RequireGlobalScope()` 标记，对全局配置接口校验“全部数据”范围。
 * 未登录（无 `req.user`）时放行，与原先 `if (user)` 的可选守卫语义保持一致，
 * 认证本身仍由全局 `JwtAuthGuard` 负责。
 */
@Injectable()
export class DataScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly dataScope: DataScopeService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(
      GLOBAL_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const request = context.switchToHttp().getRequest<{
      user?: AuthUser;
    }>();
    if (!request.user) return true;

    await this.dataScope.assertGlobalConfigAccess(request.user);
    return true;
  }
}
