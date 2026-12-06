import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';

import { RedisService } from '../../redis/redis.service';
import { MenuService } from '../menu/menu.service';
import { UsersService } from '../users/users.service';
import { UserEntity } from '../users/user.entity';

/** 登录后签发的一对令牌 */
export interface TokenPair {
  /** 访问令牌，放入 Authorization 头 */
  accessToken: string;
  /** 刷新令牌，写入 HttpOnly Cookie */
  refreshToken: string;
}

/**
 * 认证服务：登录校验、令牌签发与刷新、登出与权限码查询。
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly menus: MenuService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  /** refresh token 的签名密钥 */
  private get refreshSecret() {
    return this.config.get('JWT_REFRESH_SECRET', 'refresh_token_secret');
  }

  /** refresh token 在 Redis 中的保存时长，30 天 */
  private get refreshTtl() {
    return 60 * 60 * 24 * 30;
  }

  /**
   * 校验用户名、密码与账号状态。
   *
   * @param username 登录用户名
   * @param password 明文密码
   */
  async validateUser(username: string, password: string) {
    const user = await this.users.findByUsername(username, true);
    if (!user || !user.password) {
      throw new ForbiddenException('Username or password is incorrect.');
    }
    const matched = await bcrypt.compare(password, user.password);
    if (!matched) {
      throw new ForbiddenException('Username or password is incorrect.');
    }
    if (user.status !== 1) {
      throw new ForbiddenException('Account is disabled.');
    }
    return user;
  }

  /**
   * 登录：校验账号、签发令牌并缓存 refresh token。
   *
   * @param username 登录用户名
   * @param password 明文密码
   */
  async login(username: string, password: string) {
    const user = await this.validateUser(username, password);
    const tokens = await this.signTokens(user);
    await this.redis.set(
      `auth:refresh:${user.id}`,
      tokens.refreshToken,
      this.refreshTtl,
    );
    return { user, ...tokens };
  }

  /**
   * 刷新访问令牌。
   *
   * 校验 refresh token 签名与 Redis 中保存的值，沿用原 refresh token。
   *
   * @param refreshToken Cookie 中的刷新令牌
   */
  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new ForbiddenException('Forbidden Exception');
    }
    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new ForbiddenException('Forbidden Exception');
    }
    const cached = await this.redis.get(`auth:refresh:${payload.sub}`);
    if (!cached || cached !== refreshToken) {
      throw new ForbiddenException('Forbidden Exception');
    }
    const user = await this.users.findById(payload.sub);
    if (!user || user.status !== 1) {
      throw new ForbiddenException('Forbidden Exception');
    }
    // 与既有 mock 行为保持一致：复用同一个 refresh token，仅签发新的 access token
    return this.signAccessToken(user);
  }

  /**
   * 登出：删除服务端保存的 refresh token。
   *
   * @param userId 当前用户 ID
   */
  async logout(userId?: string) {
    if (userId) {
      await this.redis.del(`auth:refresh:${userId}`);
    }
    return '';
  }

  /**
   * 查询当前用户的按钮权限码。
   *
   * @param userId 用户 ID
   */
  async accessCodes(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Unauthorized Exception');
    return this.menus.codesForUser(user.roles ?? []);
  }

  /**
   * 转换为前端登录用户信息。
   *
   * @param user 用户实体
   */
  toProfile(user: UserEntity) {
    return {
      userId: user.id,
      username: user.username,
      realName: user.name,
      avatar: '',
      roles: user.roles ?? [],
      homePath: user.homePath,
    };
  }

  /**
   * 签发 access token。
   *
   * @param user 用户实体
   */
  private async signAccessToken(user: UserEntity) {
    const payload = { sub: user.id, username: user.username };
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', 'access_token_secret'),
      expiresIn: this.config.get('JWT_ACCESS_EXPIRES', '7d'),
    });
  }

  /**
   * 同时签发 access token 与 refresh token。
   *
   * @param user 用户实体
   */
  private async signTokens(user: UserEntity): Promise<TokenPair> {
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, username: user.username },
      {
        secret: this.refreshSecret,
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES', '30d'),
      },
    );
    return {
      accessToken: await this.signAccessToken(user),
      refreshToken,
    };
  }
}
