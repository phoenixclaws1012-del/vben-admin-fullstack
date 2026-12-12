import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/entities/dept.entity';
import { OnlineController } from './online.controller';
import { OnlineService } from './online.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([DeptEntity]),
    AuthModule,
    DataScopeModule,
  ],
  controllers: [OnlineController],
  providers: [OnlineService],
})
/** 在线用户模块：会话列表与强制下线。 */
export class OnlineModule {}
