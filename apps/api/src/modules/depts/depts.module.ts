import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UserEntity } from '../users/user.entity';
import { DeptEntity } from './dept.entity';
import { DeptsController } from './depts.controller';
import { DeptsService } from './depts.service';

@Module({
  imports: [TypeOrmModule.forFeature([DeptEntity, UserEntity])],
  controllers: [DeptsController],
  providers: [DeptsService],
  exports: [DeptsService],
})
/** 部门模块：注册部门与用户实体、控制器与服务。 */
export class DeptsModule {}
