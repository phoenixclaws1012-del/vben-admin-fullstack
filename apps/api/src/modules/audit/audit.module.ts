import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { AgentAuditController } from './audit.controller';
import { AgentAuditService } from './audit.service';
import { AgentAuditEntity } from './entities/audit.entity';

/**
 * Agent 操作审计模块。
 *
 * 提供审计记录写入与只读查询；导出服务供 Agent 配置、工具、指标、模型、
 * 知识库等模块在业务边界埋点复用。
 */
@Module({
  controllers: [AgentAuditController],
  exports: [AgentAuditService],
  imports: [TypeOrmModule.forFeature([AgentAuditEntity]), DataScopeModule],
  providers: [AgentAuditService],
})
export class AuditModule {}
