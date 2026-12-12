import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { NoticeModule } from '../notice/notice.module';
import { UserEntity } from '../users/entities/user.entity';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity]),
    AuthModule,
    DataScopeModule,
    NoticeModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
/** 仪表盘模块：运营概况与个人工作台聚合。 */
export class DashboardModule {}
