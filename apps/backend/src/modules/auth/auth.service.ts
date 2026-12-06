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

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly menus: MenuService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  private get refreshSecret() {
    return this.config.get('JWT_REFRESH_SECRET', 'refresh_token_secret');
  }

  private get refreshTtl() {
    return 60 * 60 * 24 * 30;
  }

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

  async logout(userId?: string) {
    if (userId) {
      await this.redis.del(`auth:refresh:${userId}`);
    }
    return '';
  }

  async accessCodes(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Unauthorized Exception');
    return this.menus.codesForUser(user.roles ?? []);
  }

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

  private async signAccessToken(user: UserEntity) {
    const payload = { sub: user.id, username: user.username };
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', 'access_token_secret'),
      expiresIn: this.config.get('JWT_ACCESS_EXPIRES', '7d'),
    });
  }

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
