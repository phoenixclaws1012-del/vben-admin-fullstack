import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { RoleEntity } from '../roles/entities/role.entity';
import { UserEntity } from '../users/entities/user.entity';
import { DeptsController } from './depts.controller';
import { DeptsService } from './depts.service';
import { DeptLeaderLogEntity } from './entities/dept-leader-log.entity';
import { DeptEntity } from './entities/dept.entity';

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
