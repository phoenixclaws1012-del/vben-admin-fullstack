import type { CanActivate, ExecutionContext } from '@nestjs/common';

import type { AuthUser } from '../../common/current-user.decorator';

import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { DataScopeService } from './data-scope.service';
import { DEPT_SCOPE_KEY } from './require-dept-scope.decorator';
import { GLOBAL_SCOPE_KEY } from './require-global-scope.decorator';

/**
 * 数据范围守卫。
 *
 * 读取 `@RequireGlobalScope()` 与 `@RequireDeptScope()` 标记：
 * 前者要求“全部数据”范围，后者要求目标部门在操作人可见范围内。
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
    const deptParam = this.reflector.getAllAndOverride<string>(DEPT_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required && !deptParam) return true;

    const request = context.switchToHttp().getRequest<{
      body?: Record<string, unknown>;
      params?: Record<string, string>;
      query?: Record<string, unknown>;
      user?: AuthUser;
    }>();
    if (!request.user) return true;

    if (required) {
      await this.dataScope.assertGlobalConfigAccess(request.user);
    }

    if (deptParam) {
      const deptId =
        request.params?.[deptParam] ??
        request.body?.[deptParam] ??
        request.query?.[deptParam];
      if (typeof deptId !== 'string' || deptId === '') {
        // 参数缺失或非字符串留给业务层报错，守卫只负责范围校验
        return true;
      }
      const scope = await this.dataScope.resolve(request.user);
      this.dataScope.assertDeptAccessible(scope, deptId);
    }

    return true;
  }
}
