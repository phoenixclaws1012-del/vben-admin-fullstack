import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DeptEntity } from '../depts/dept.entity';
import { RoleEntity } from '../roles/role.entity';
import { DataScopeContextInterceptor } from './data-scope-context.interceptor';
import { DataScopeGuard } from './data-scope.guard';
import { DataScopeService } from './data-scope.service';

/**
 * 数据权限模块：提供基于角色数据范围的查询过滤、越权校验，
 * 以及请求级缓存与 `@RequireGlobalScope()` 守卫。
 */
@Module({
  imports: [TypeOrmModule.forFeature([RoleEntity, DeptEntity])],
  providers: [
    DataScopeService,
    DataScopeGuard,
    { provide: APP_INTERCEPTOR, useClass: DataScopeContextInterceptor },
  ],
  exports: [DataScopeGuard, DataScopeService],
})
export class DataScopeModule {}
