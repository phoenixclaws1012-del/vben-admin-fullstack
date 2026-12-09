import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { SystemConfigModule } from '../config/config.module';
import { FilesModule } from '../files/files.module';
import { LogModule } from '../log/log.module';
import { MenuModule } from '../menu/menu.module';
import { UsersModule } from '../users/users.module';
import { AuthController, UserInfoController } from './auth.controller';
import { JwtAuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { CaptchaService } from './captcha.service';
import { PermissionsGuard } from './permissions.guard';
import { SessionService } from './session.service';

@Module({
  imports: [
    JwtModule.register({}),
    UsersModule,
    MenuModule,
    FilesModule,
    LogModule,
    SystemConfigModule,
  ],
  controllers: [AuthController, UserInfoController],
  exports: [SessionService],
  providers: [
    AuthService,
    CaptchaService,
    SessionService,
    JwtAuthGuard,
    PermissionsGuard,
    // 先校验登录，再校验权限；PermissionsGuard 内部也会兜底执行登录校验
    {
      provide: APP_GUARD,
      useExisting: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useExisting: PermissionsGuard,
    },
  ],
})
/** 认证模块：装配 JWT 守卫、权限守卫、会话服务与用户菜单依赖。 */
export class AuthModule {}
