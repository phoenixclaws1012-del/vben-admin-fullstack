import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';

import { isIpAllowed } from '../../common/ip-match.util';
import { RedisService } from '../../redis/redis.service';
import { SystemConfigService } from '../config/config.service';
import { LoginLogService } from '../log/login-log.service';
import { MenuService } from '../menu/menu.service';
import { UserEntity } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { SessionService } from './session.service';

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
  /** refresh token 的签名密钥 */
  private get refreshSecret() {
    return this.config.get('JWT_REFRESH_SECRET', 'refresh_token_secret');
  }

  constructor(
    private readonly users: UsersService,
    private readonly menus: MenuService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly session: SessionService,
    @Optional() private readonly loginLogs?: LoginLogService,
    @Optional() private readonly systemConfig?: SystemConfigService,
  ) {}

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
   * 修改当前用户密码，成功后吊销所有 refresh token。
   *
   * @param userId 当前用户 ID
   * @param oldPassword 原密码
   * @param newPassword 新密码
   */
  async changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
  ) {
    const user = await this.users.findByIdWithPassword(userId);
    if (!user?.password)
      throw new UnauthorizedException('Unauthorized Exception');
    const matched = await bcrypt.compare(oldPassword, user.password);
    if (!matched) throw new BadRequestException('原密码不正确');
    const same = await bcrypt.compare(newPassword, user.password);
    if (same) throw new BadRequestException('新密码不能与原密码相同');
    await this.users.updatePassword(
      userId,
      await bcrypt.hash(newPassword, 10),
      false,
    );
    // 改密后让该用户全部会话失效，其它设备需要重新登录
    await this.session.revokeUser(userId);
  }

  /**
   * 查询当前用户完整资料（含角色名称）。
   *
   * @param userId 当前用户 ID
   */
  async getProfile(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Unauthorized Exception');
    const roles = user.roles ?? [];
    return {
      userId: user.id,
      username: user.username,
      realName: user.name,
      avatar: user.avatar ?? '',
      introduction: user.introduction ?? '',
      roles,
      roleNames: await this.users.roleNames(roles),
      homePath: user.homePath,
      mustChangePassword: user.mustChangePassword,
    };
  }

  /**
   * 登录：校验账号、签发令牌并缓存 refresh token。
   *
   * @param username 登录用户名
   * @param password 明文密码
   */
  async login(
    username: string,
    password: string,
    ip = 'unknown',
    userAgent = '',
  ) {
    const accountKey = `auth:login:fail:account:${username.toLowerCase()}`;
    const ipKey = `auth:login:fail:ip:${ip}`;
    try {
      await this.assertLoginAllowed(accountKey, ipKey);
    } catch (error) {
      await this.recordLoginLog({
        username,
        status: 0,
        message: this.loginErrorMessage(error),
        ip,
        userAgent,
      });
      throw error;
    }

    try {
      await this.assertIpAllowed(ip);
    } catch (error) {
      await this.recordLoginLog({
        username,
        status: 0,
        message: this.loginErrorMessage(error),
        ip,
        userAgent,
      });
      throw error;
    }

    let user: UserEntity;
    try {
      user = await this.validateUser(username, password);
      await this.applyPasswordExpiry(user);
    } catch (error) {
      await this.recordLoginFailure(accountKey, ipKey);
      await this.recordLoginLog({
        username,
        status: 0,
        message: this.loginErrorMessage(error),
        ip,
        userAgent,
      });
      throw error;
    }

    // 登录成功清除该账号的失败计数
    await this.redis.del(accountKey);
    const sid = randomUUID();
    const tokens = await this.signTokens(user, sid);
    if (!(await this.session.allowMultiDevice())) {
      // 单设备模式：新登录踢掉旧会话
      await this.session.revokeUser(user.id);
    }
    await this.session.create(
      {
        deptId: user.deptId,
        ip,
        name: user.name,
        refreshToken: tokens.refreshToken,
        userAgent,
        userId: user.id,
        username: user.username,
      },
      sid,
    );
    await this.recordLoginLog({
      username: user.username,
      userId: user.id,
      name: user.name,
      status: 1,
      ip,
      userAgent,
    });
    return { user, ...tokens };
  }

  /**
   * 登出：删除服务端保存的 refresh token，并记录退出日志。
   *
   * @param userId 当前用户 ID
   * @param user 当前用户信息，用于日志展示
   * @param ip 客户端 IP
   * @param userAgent 浏览器 UA
   */
  async logout(
    userId?: string,
    user?: { name?: string; username?: string; sid?: string },
    ip = 'unknown',
    userAgent = '',
  ) {
    if (user?.sid) {
      await this.session.revoke(user.sid);
    } else if (userId) {
      await this.session.revokeUser(userId);
    }
    if (userId) {
      await this.recordLoginLog({
        username: user?.username,
        userId,
        name: user?.name,
        status: 1,
        message: '退出登录',
        ip,
        userAgent,
      });
    }
    return '';
  }

  /**
   * 刷新访问令牌。
   *
   * 校验 refresh token 签名与 Redis 中保存的值，沿用原 refresh token。
   * 成功与失败都写入登录日志，便于排查会话异常。
   *
   * @param refreshToken Cookie 中的刷新令牌
   * @param ip 客户端 IP
   * @param userAgent 浏览器 UA
   */
  async refresh(refreshToken: string, ip = 'unknown', userAgent = '') {
    if (!refreshToken) {
      await this.recordLoginLog({
        status: 0,
        message: '刷新令牌缺失',
        ip,
        userAgent,
      });
      throw new ForbiddenException('Forbidden Exception');
    }
    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      await this.recordLoginLog({
        status: 0,
        message: '刷新令牌无效',
        ip,
        userAgent,
      });
      throw new ForbiddenException('Forbidden Exception');
    }
    const session = await this.session.get(payload.sid);
    if (!session || session.userId !== payload.sub) {
      await this.recordLoginLog({
        username: payload.username,
        userId: payload.sub,
        status: 0,
        message: '会话已失效',
        ip,
        userAgent,
      });
      throw new ForbiddenException('Forbidden Exception');
    }
    if (!this.session.isSameRefreshToken(session, refreshToken)) {
      await this.recordLoginLog({
        username: payload.username,
        userId: payload.sub,
        status: 0,
        message: '刷新令牌已失效',
        ip,
        userAgent,
      });
      throw new ForbiddenException('Forbidden Exception');
    }
    if (await this.session.isIdleExpired(session)) {
      await this.session.revoke(session.sid);
      await this.recordLoginLog({
        username: payload.username,
        userId: payload.sub,
        status: 0,
        message: '会话空闲超时',
        ip,
        userAgent,
      });
      throw new ForbiddenException('Forbidden Exception');
    }
    const user = await this.users.findById(payload.sub);
    if (!user || user.status !== 1) {
      await this.recordLoginLog({
        username: payload.username,
        userId: payload.sub,
        status: 0,
        message: '账号已被禁用',
        ip,
        userAgent,
      });
      throw new ForbiddenException('Forbidden Exception');
    }
    await this.applyPasswordExpiry(user);
    await this.recordLoginLog({
      username: user.username,
      userId: user.id,
      name: user.name,
      status: 1,
      message: '刷新令牌成功',
      ip,
      userAgent,
    });
    await this.session.touch(session);
    // 与既有 mock 行为保持一致：复用同一个 refresh token，仅签发新的 access token
    return this.signAccessToken(user, session.sid);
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
      avatar: user.avatar ?? '',
      roles: user.roles ?? [],
      homePath: user.homePath,
      mustChangePassword: user.mustChangePassword,
    };
  }

  /**
   * 更新当前用户头像地址。
   *
   * @param userId 当前用户 ID
   * @param avatar 头像相对路径
   */
  async updateAvatar(userId: string, avatar: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Unauthorized Exception');
    user.avatar = avatar;
    await this.users.save(user);
    return { avatar };
  }

  /**
   * 更新当前用户个人资料。
   *
   * @param userId 当前用户 ID
   * @param body 待更新字段
   */
  async updateProfile(
    userId: string,
    body: { introduction?: string; realName?: string },
  ) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Unauthorized Exception');
    if (body.realName !== undefined) {
      const realName = body.realName.trim();
      if (!realName) throw new BadRequestException('姓名不能为空');
      user.name = realName;
    }
    if (body.introduction !== undefined) {
      user.introduction = body.introduction.trim() || null;
    }
    await this.users.save(user);
    return this.getProfile(userId);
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
      throw new ForbiddenException('账号或密码错误');
    }
    const matched = await bcrypt.compare(password, user.password);
    if (!matched) {
      throw new ForbiddenException('账号或密码错误');
    }
    if (user.status !== 1) {
      throw new ForbiddenException('账号已被禁用');
    }
    return user;
  }

  /**
   * 密码过期时打上“必须先改密”标记。
   *
   * 有效期来自参数配置 `security.password.expireDays`，0 表示不过期；
   * 过期后复用首次登录改密的强制流程，无需新增字段或拦截规则。
   *
   * @param user 已校验通过的用户
   */
  private async applyPasswordExpiry(user: UserEntity) {
    if (user.mustChangePassword) return;
    const expireDays = Number(
      (await this.systemConfig?.getNumber('security.password.expireDays', 0)) ??
        0,
    );
    if (expireDays <= 0) return;
    const changedAt = new Date(
      user.passwordUpdatedAt ?? user.createTime ?? Date.now(),
    ).getTime();
    if (Number.isNaN(changedAt)) return;
    const ageDays = (Date.now() - changedAt) / (24 * 60 * 60 * 1000);
    if (ageDays < expireDays) return;
    user.mustChangePassword = true;
    await this.users.save(user);
  }

  /**
   * 校验登录 IP 是否在白名单内；未配置白名单时直接放行。
   *
   * @param ip 客户端 IP
   */
  private async assertIpAllowed(ip: string) {
    const rules = await this.systemConfig?.getString(
      'security.login.ipWhitelist',
      '',
    );
    if (!isIpAllowed(ip, rules)) {
      throw new ForbiddenException('当前 IP 不在登录白名单内');
    }
  }

  /**
   * 登录失败次数限制：同一账号 5 次、同一 IP 20 次，锁定 10 分钟。
   *
   * @param accountKey 账号失败计数键
   * @param ipKey IP 失败计数键
   */
  private async assertLoginAllowed(accountKey: string, ipKey: string) {
    const [accountFails, ipFails] = await Promise.all([
      this.redis.get(accountKey),
      this.redis.get(ipKey),
    ]);
    if (Number(accountFails ?? 0) >= 5 || Number(ipFails ?? 0) >= 20) {
      throw new HttpException(
        '登录失败次数过多，请 10 分钟后再试',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** 把登录异常转换为可读原因。 */
  private loginErrorMessage(error: unknown) {
    if (error instanceof HttpException) return error.message;
    return error instanceof Error ? error.message : '登录失败';
  }

  /**
   * 记录一次登录失败，并设置 10 分钟过期时间。
   *
   * @param accountKey 账号失败计数键
   * @param ipKey IP 失败计数键
   */
  private async recordLoginFailure(accountKey: string, ipKey: string) {
    const accountCount = await this.redis.incr(accountKey);
    if (accountCount === 1) await this.redis.expire(accountKey, 600);
    const ipCount = await this.redis.incr(ipKey);
    if (ipCount === 1) await this.redis.expire(ipKey, 600);
  }

  /** 写入登录日志，未注入服务时静默跳过（单元测试等场景）。 */
  private async recordLoginLog(data: {
    ip?: string;
    message?: string;
    name?: null | string;
    status: 0 | 1;
    userAgent?: string;
    userId?: null | string;
    username?: string;
  }) {
    await this.loginLogs?.record(data);
  }

  /**
   * 签发 access token。
   *
   * @param user 用户实体
   * @param sid 会话 ID
   */
  private async signAccessToken(user: UserEntity, sid: string) {
    const payload = { sub: user.id, username: user.username, sid };
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', 'access_token_secret'),
      expiresIn: this.config.get('JWT_ACCESS_EXPIRES', '7d'),
    });
  }

  /**
   * 同时签发 access token 与 refresh token。
   *
   * @param user 用户实体
   * @param sid 会话 ID
   */
  private async signTokens(user: UserEntity, sid: string): Promise<TokenPair> {
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, username: user.username, sid },
      {
        secret: this.refreshSecret,
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES', '30d'),
      },
    );
    return {
      accessToken: await this.signAccessToken(user, sid),
      refreshToken,
    };
  }
}
