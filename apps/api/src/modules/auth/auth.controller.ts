import type { Response } from 'express';

import type { AuthUser } from '../../common/current-user.decorator';

import { unlink } from 'node:fs/promises';
import { join } from 'node:path';

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Ip,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';

import { CurrentUser } from '../../common/current-user.decorator';
import { Public, SkipWrap } from '../../common/decorators';
import { FilesService } from '../files/files.service';
import { AuthService } from './auth.service';
import { CaptchaService } from './captcha.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

const REFRESH_COOKIE = 'jwt';

/**
 * 认证接口：登录、刷新令牌、登出与权限码。
 */
@ApiTags('认证')
@Controller('auth')
export class AuthController {
  /** refresh token Cookie 是否只允许 HTTPS 传输 */
  private get cookieSecure() {
    const setting = this.config.get<boolean | string>('COOKIE_SECURE');
    if (setting === undefined) {
      return this.config.get('NODE_ENV') === 'production';
    }
    return String(setting).toLowerCase() === 'true';
  }

  constructor(
    private readonly auth: AuthService,
    private readonly captcha: CaptchaService,
    private readonly config: ConfigService,
  ) {}

  /** 修改当前用户密码 */
  @ApiOperation({ summary: '修改当前用户密码' })
  @Put('password')
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() body: ChangePasswordDto,
  ) {
    await this.auth.changePassword(user.id, body.oldPassword, body.newPassword);
    return null;
  }

  /** 查询当前用户的按钮权限码 */
  @ApiOperation({ summary: '查询当前用户权限码' })
  @Get('codes')
  async codes(@CurrentUser() user: AuthUser) {
    return this.auth.accessCodes(user.id);
  }

  /** 获取登录图形验证码；未开启时返回 enabled=false */
  @ApiOperation({ summary: '获取登录验证码' })
  @Get('captcha')
  @Public()
  async getCaptcha() {
    return this.captcha.create();
  }

  /**
   * 账号密码登录，成功后写入 refresh token Cookie。
   */
  @ApiOperation({ summary: '账号密码登录' })
  @Post('login')
  @Public()
  async login(
    @Body() body: LoginDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const username = String(body.username ?? '');
    const password = String(body.password ?? '');
    if (!username || !password) {
      throw new BadRequestException('Username and password are required');
    }
    await this.captcha.verify(body.captchaId, body.captchaCode);
    const { user, accessToken, refreshToken } = await this.auth.login(
      username,
      password,
      ip,
      userAgent,
    );
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: this.cookieSecure,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
    return { ...this.auth.toProfile(user), accessToken };
  }

  /** 登出并清除 refresh token Cookie */
  @ApiOperation({ summary: '登出' })
  @Post('logout')
  async logout(
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(user?.id, user, ip, userAgent);
    res.clearCookie(REFRESH_COOKIE, { path: '/' });
    return '';
  }

  /**
   * 使用 Cookie 中的 refresh token 换取新的 access token。
   */
  @ApiOperation({ summary: '刷新 access token' })
  @Post('refresh')
  @Public()
  @SkipWrap()
  async refresh(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req?.cookies?.[REFRESH_COOKIE];
    const ip = String(req?.ip ?? req?.socket?.remoteAddress ?? 'unknown');
    const userAgent = String(req?.headers?.['user-agent'] ?? '');
    const accessToken = await this.auth.refresh(refreshToken, ip, userAgent);
    // 续期 cookie，refresh token 本身不变
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: this.cookieSecure,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
    return accessToken;
  }
}

/**
 * 当前登录用户信息接口。
 */
@ApiTags('认证')
@Controller('user')
export class UserInfoController {
  constructor(
    private readonly auth: AuthService,
    private readonly files: FilesService,
  ) {}

  /** 查询当前登录用户信息 */
  @ApiOperation({ summary: '查询当前登录用户信息' })
  @Get('info')
  async info(@CurrentUser() user: AuthUser) {
    return this.auth.getProfile(user.id);
  }

  /** 更新当前登录用户个人资料 */
  @ApiOperation({ summary: '更新当前登录用户个人资料' })
  @Put('profile')
  async updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateProfileDto,
  ) {
    return this.auth.updateProfile(user.id, body);
  }

  /** 上传并更新当前用户头像 */
  @ApiOperation({ summary: '上传当前用户头像' })
  @Post('avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      fileFilter: (_request, file, callback) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.mimetype)) {
          callback(new BadRequestException('仅支持 JPG/PNG/WebP 图片'), false);
          return;
        }
        callback(null, true);
      },
      limits: { fileSize: 2 * 1024 * 1024 },
      storage: memoryStorage(),
    }),
  )
  async uploadAvatar(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) throw new BadRequestException('请选择图片文件');
    const previous = await this.auth.getProfile(user.id);
    // 头像固定为单引用，登记进 sys_file 后由引用计数保护，清理任务不会误删
    const saved = await this.files.upload(file, user, 'avatar', {
      allowedExts: ['jpg', 'jpeg', 'png', 'webp'],
      maxSizeMb: 2,
    });
    await this.files.adjustReference(saved.id, 1);
    try {
      const result = await this.auth.updateAvatar(user.id, saved.url);
      if (previous.avatar && previous.avatar !== saved.url) {
        const released = await this.files.releaseByUrl(previous.avatar);
        // 兼容历史 /uploads/avatars 目录下的未登记头像
        if (!released && previous.avatar.startsWith('/uploads/avatars/')) {
          await unlink(join(process.cwd(), previous.avatar)).catch(() => {});
        }
      }
      return result;
    } catch (error) {
      await this.files.releaseByUrl(saved.url);
      throw error;
    }
  }
}
