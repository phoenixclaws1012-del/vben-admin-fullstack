import { Module } from '@nestjs/common';

import { AgentToolsModule } from '../../agent-tools/agent-tools.module';
import { AuditModule } from '../../audit/audit.module';
import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentEvaluationService } from '../eval/agent-evaluation.service';
import { AgentConfigService } from './agent-config.service';
import { AgentDefinitionService } from './agent-definition.service';
import { AgentConfigController } from './config.controller';

/**
 * Agent 定义与配置：定义 / 版本 / 发布下线、模型供应商配置、发布前评测。
 *
 * 评测服务被定义服务在发布时调用，两者放同一模块避免循环依赖；
 * 评测 controller 单独放 `EvalModule`。
 */
@Module({
  controllers: [AgentConfigController],
  exports: [AgentDefinitionService, AgentEvaluationService],
  imports: [
    AgentEntitiesModule,
    AgentToolsModule,
    AuditModule,
    DataScopeModule,
  ],
  providers: [
    AgentConfigService,
    AgentDefinitionService,
    AgentEvaluationService,
  ],
})
export class AgentDefinitionModule {}
