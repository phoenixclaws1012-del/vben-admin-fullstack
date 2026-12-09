import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SystemConfigModule } from '../config/config.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/dept.entity';
import { LogModule } from '../log/log.module';
import { MenuModule } from '../menu/menu.module';
import { PostEntity } from '../posts/post.entity';
import { RoleEntity } from '../roles/role.entity';
import { TransferModule } from '../transfer/transfer.module';
import { UserEntity } from './user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, DeptEntity, RoleEntity, PostEntity]),
    MenuModule,
    LogModule,
    DataScopeModule,
    SystemConfigModule,
    TransferModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
/** 用户模块：注册用户、部门与角色实体，供列表回填名称。 */
export class UsersModule {}
