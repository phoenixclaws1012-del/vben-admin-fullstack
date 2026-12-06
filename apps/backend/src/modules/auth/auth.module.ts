import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { MenuModule } from '../menu/menu.module';
import { UsersModule } from '../users/users.module';
import { AuthController, UserInfoController } from './auth.controller';
import { JwtAuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

@Module({
  imports: [JwtModule.register({}), UsersModule, MenuModule],
  controllers: [AuthController, UserInfoController],
  providers: [
    AuthService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
/** 认证模块：装配 JWT 守卫、认证服务与用户菜单依赖。 */
export class AuthModule {}
