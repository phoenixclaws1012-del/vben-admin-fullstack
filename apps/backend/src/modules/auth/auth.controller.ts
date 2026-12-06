import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Response } from 'express';

import { Public, SkipWrap } from '../../common/decorators';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { AuthService } from './auth.service';

const REFRESH_COOKIE = 'jwt';

/**
 * 认证接口：登录、刷新令牌、登出与权限码。
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /**
   * 账号密码登录，成功后写入 refresh token Cookie。
   */
  @Public()
  @Post('login')
  async login(
    @Body() body: Record<string, any>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const username = String(body?.username ?? '');
    const password = String(body?.password ?? '');
    if (!username || !password) {
      throw new BadRequestException('Username and password are required');
    }
    const { user, accessToken, refreshToken } = await this.auth.login(
      username,
      password,
    );
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: false,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
    return { ...this.auth.toProfile(user), accessToken };
  }

  /**
   * 使用 Cookie 中的 refresh token 换取新的 access token。
   */
  @Public()
  @Post('refresh')
  @SkipWrap()
  async refresh(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req?.cookies?.[REFRESH_COOKIE];
    const accessToken = await this.auth.refresh(refreshToken);
    // 续期 cookie，refresh token 本身不变
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: false,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
    return accessToken;
  }

  /** 登出并清除 refresh token Cookie */
  @Post('logout')
  async logout(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(user?.id);
    res.clearCookie(REFRESH_COOKIE, { path: '/' });
    return '';
  }

  /** 查询当前用户的按钮权限码 */
  @Get('codes')
  async codes(@CurrentUser() user: AuthUser) {
    return this.auth.accessCodes(user.id);
  }
}

/**
 * 当前登录用户信息接口。
 */
@Controller('user')
export class UserInfoController {
  constructor(private readonly auth: AuthService) {}

  /** 查询当前登录用户信息 */
  @Get('info')
  async info(@CurrentUser() user: AuthUser) {
    return {
      userId: user.id,
      username: user.username,
      realName: user.name,
      avatar: '',
      roles: user.roles,
      homePath: user.homePath,
    };
  }
}
