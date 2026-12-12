import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { DataScopeContextInterceptor } from './data-scope-context.interceptor';
import { DataScopeGuard } from './data-scope.guard';
import { DataScopeService } from './data-scope.service';

/**
 * 数据权限模块：提供基于角色数据范围的查询过滤、越权校验，
 * 以及请求级缓存与 `@RequireGlobalScope()` 守卫。
 *
 * 横切模块不注册业务实体；角色/部门数据由 `DataSource` 原始 SQL 读取，
 * `DataSource` 由根 `TypeOrmModule.forRoot()` 提供。
 */
@Module({
  providers: [
    DataScopeService,
    DataScopeGuard,
    { provide: APP_INTERCEPTOR, useClass: DataScopeContextInterceptor },
  ],
  exports: [DataScopeGuard, DataScopeService],
})
export class DataScopeModule {}
