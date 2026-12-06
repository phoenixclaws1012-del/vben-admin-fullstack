import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** 请求上下文中挂载的登录用户信息 */
export interface AuthUser {
  /** 用户 ID */
  id: string;
  /** 登录用户名 */
  username: string;
  /** 用户昵称 */
  name: string;
  /** 角色编码列表 */
  roles: string[];
  /** 登录后的默认首页 */
  homePath?: string;
}

/**
 * 参数装饰器：注入当前登录用户。
 *
 * 用法：@CurrentUser() user: AuthUser。
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
