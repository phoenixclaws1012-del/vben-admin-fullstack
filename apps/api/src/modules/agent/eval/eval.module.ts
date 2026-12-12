import { Module } from '@nestjs/common';

import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentDefinitionModule } from '../definition/definition.module';
import { AgentEvalController } from './eval.controller';

/**
 * 评测接口：用例增删改查与立即评测。
 *
 * 评测逻辑本身在 `AgentDefinitionModule`（发布门槛共用），这里只挂 controller。
 */
@Module({
  controllers: [AgentEvalController],
  imports: [AgentEntitiesModule, AgentDefinitionModule, DataScopeModule],
})
export class AgentEvalModule {}
