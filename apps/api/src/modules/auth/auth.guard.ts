import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { IS_PUBLIC_KEY } from '../../common/decorators';
import { UsersService } from '../users/users.service';
import { SessionService } from './session.service';

/**
 * JWT 登录守卫。
 *
 * 校验 Authorization: Bearer token，把用户信息挂到 request.user；
 * 标注 @Public() 的接口直接放行。
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly users: UsersService,
    private readonly session: SessionService,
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

    const { user, sid } = await this.resolveUser(token);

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
      sid,
    };
    return true;
  }

  /**
   * 按 token 还原登录用户。
   *
   * 登录守卫和「需要鉴权的静态资源」共用同一套校验：
   * JWT 签名 → Redis 会话（强制下线、空闲超时）→ 用户状态。
   * 这里不做「首次登录必须改密」的拦截，那个限制只属于业务接口。
   *
   * @param token access token
   */
  async resolveUser(token: string) {
    if (!token) throw new UnauthorizedException('Unauthorized Exception');

    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', 'access_token_secret'),
      });
    } catch {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    // 会话校验：access token 只带 sid，真实登录态以 Redis 为准。
    // 强制下线 / 空闲超时删除会话后，旧 token 会立即失效。
    const sessionValid = await this.validateSession(payload);
    if (!sessionValid) {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    const user = await this.users.findById(payload.sub);
    if (!user || user.status !== 1) {
      throw new UnauthorizedException('Unauthorized Exception');
    }
    return { sid: payload.sid as string, user };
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

  /**
   * 校验 Redis 中的会话状态。
   *
   * - token 未携带 sid（升级前的旧 token）视为无效；
   * - 会话被删除（强制下线、登出、改密）立即返回 false；
   * - 空闲超时会主动清理会话；
   * - Redis 异常时降级为只校验 JWT 签名，并打印告警，避免整站不可用。
   *
   * @param payload JWT 载荷
   */
  private async validateSession(payload: any): Promise<boolean> {
    if (!payload?.sid) return false;
    try {
      const session = await this.session.get(payload.sid);
      if (!session || session.userId !== payload.sub) return false;
      const idleExpired = await this.session.isIdleExpired(session);
      if (idleExpired) {
        await this.session.revoke(session.sid);
        return false;
      }
      await this.session.touch(session);
      return true;
    } catch (error) {
      this.logger.warn(
        `会话校验失败，降级为 JWT 校验：${(error as Error).message}`,
      );
      return true;
    }
  }
}
