import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { RoleEntity } from '../roles/role.entity';
import { UserEntity } from '../users/user.entity';
import { DeptLeaderLogEntity } from './dept-leader-log.entity';
import { DeptEntity } from './dept.entity';
import { DeptsController } from './depts.controller';
import { DeptsService } from './depts.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DeptEntity,
      DeptLeaderLogEntity,
      RoleEntity,
      UserEntity,
    ]),
    DataScopeModule,
  ],
  controllers: [DeptsController],
  providers: [DeptsService],
  exports: [DeptsService],
})
/** 部门模块：注册部门与用户实体、控制器与服务。 */
export class DeptsModule {}
