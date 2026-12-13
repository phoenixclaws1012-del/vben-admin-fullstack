import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SystemConfigModule } from '../config/config.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/entities/dept.entity';
import { LogModule } from '../log/log.module';
import { MenuModule } from '../menu/menu.module';
import { PostEntity } from '../posts/entities/post.entity';
import { RoleEntity } from '../roles/entities/role.entity';
import { TransferModule } from '../transfer/transfer.module';
import { UserEntity } from './entities/user.entity';
import { UsersBatchService } from './users-batch.service';
import { UsersExportService } from './users-export.service';
import { UsersImportService } from './users-import.service';
import { UsersQueryService } from './users-query.service';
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
  providers: [
    UsersBatchService,
    UsersExportService,
    UsersImportService,
    UsersQueryService,
    UsersService,
  ],
  exports: [UsersExportService, UsersImportService, UsersService],
})
/** 用户模块：注册用户、部门与角色实体，供列表回填名称。 */
export class UsersModule {}
