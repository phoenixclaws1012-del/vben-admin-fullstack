import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { RoleEntity } from '../roles/role.entity';
import { UserEntity } from '../users/user.entity';
import { MenuTrashEntity } from './menu-trash.entity';
import { MenuController, SystemMenuController } from './menu.controller';
import { MenuEntity } from './menu.entity';
import { MenuService } from './menu.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MenuEntity,
      RoleEntity,
      UserEntity,
      MenuTrashEntity,
    ]),
    DataScopeModule,
  ],
  controllers: [SystemMenuController, MenuController],
  providers: [MenuService],
  exports: [MenuService],
})
/** 菜单模块：注册菜单与角色实体、控制器与服务。 */
export class MenuModule {}
