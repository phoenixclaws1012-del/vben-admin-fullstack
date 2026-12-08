import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/dept.entity';
import { MenuEntity } from '../menu/menu.entity';
import { UserEntity } from '../users/user.entity';
import { RoleScopeLogEntity } from './role-scope-log.entity';
import { RoleEntity } from './role.entity';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoleEntity,
      UserEntity,
      DeptEntity,
      MenuEntity,
      RoleScopeLogEntity,
    ]),
    DataScopeModule,
  ],
  controllers: [RolesController],
  providers: [RolesService],
  exports: [RolesService],
})
/** 角色模块：注册角色与用户实体、控制器与服务。 */
export class RolesModule {}
