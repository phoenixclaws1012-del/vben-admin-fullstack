import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DeptEntity } from '../depts/dept.entity';
import { RoleEntity } from '../roles/role.entity';
import { DataScopeService } from './data-scope.service';

/**
 * 数据权限模块：提供基于角色数据范围的查询过滤与越权校验。
 */
@Module({
  imports: [TypeOrmModule.forFeature([RoleEntity, DeptEntity])],
  providers: [DataScopeService],
  exports: [DataScopeService],
})
export class DataScopeModule {}
