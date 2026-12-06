import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { IS_PUBLIC_KEY } from '../../common/decorators';
import { UsersService } from '../users/users.service';

/**
 * JWT 登录守卫。
 *
 * 校验 Authorization: Bearer token，把用户信息挂到 request.user；
 * 标注 @Public() 的接口直接放行。
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly users: UsersService,
  ) {}

  /**
   * 判断当前请求是否允许访问。
   *
   * @param context 执行上下文
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization as string | undefined;
    if (!authHeader?.startsWith('Bearer')) {
      throw new UnauthorizedException('Unauthorized Exception');
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', 'access_token_secret'),
      });
    } catch {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    const user = await this.users.findById(payload.sub);
    if (!user || user.status !== 1) {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    // 初始密码未修改前，只允许访问改密、登出、权限码和当前用户信息
    if (
      user.mustChangePassword &&
      !this.isAllowedBeforePasswordChange(request)
    ) {
      throw new ForbiddenException('请先修改初始密码');
    }

    request.user = {
      id: user.id,
      deptId: user.deptId,
      username: user.username,
      name: user.name,
      roles: user.roles ?? [],
      homePath: user.homePath,
      mustChangePassword: user.mustChangePassword,
    };
    return true;
  }

  /**
   * 判断“首次登录必须改密”的用户能否访问当前接口。
   *
   * 只放行完成改密所必需的最小接口集合，避免用初始密码调用业务接口。
   *
   * @param request 当前 HTTP 请求
   */
  private isAllowedBeforePasswordChange(request: any): boolean {
    const path = String(request?.path ?? request?.url ?? '').split('?')[0];
    return [
      /\/auth\/password$/,
      /\/auth\/logout$/,
      /\/auth\/codes$/,
      /\/user\/info$/,
    ].some((pattern) => pattern.test(path));
  }
}
