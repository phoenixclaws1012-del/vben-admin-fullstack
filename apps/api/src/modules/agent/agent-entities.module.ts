import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgentArtifactEntity } from './entities/agent-artifact.entity';
import { AgentDefinitionEntity } from './entities/agent-definition.entity';
import { AgentEvalCaseEntity } from './entities/agent-eval-case.entity';
import { AgentFeedbackEntity } from './entities/agent-feedback.entity';
import { AgentMessageEntity } from './entities/agent-message.entity';
import { AgentModelProviderEntity } from './entities/agent-model-provider.entity';
import { AgentModelEntity } from './entities/agent-model.entity';
import { AgentRunEntity } from './entities/agent-run.entity';
import { AgentSessionEntity } from './entities/agent-session.entity';
import { AgentSpanEntity } from './entities/agent-span.entity';
import { AgentToolRevisionEntity } from './entities/agent-tool-revision.entity';
import { AgentToolEntity } from './entities/agent-tool.entity';
import { AgentUserMemoryEntity } from './entities/agent-user-memory.entity';
import { MetricDefinitionRevisionEntity } from './entities/metric-definition-revision.entity';
import { MetricDefinitionEntity } from './entities/metric-definition.entity';

/**
 * Agent 域全部表实体。
 *
 * 各 feature 模块统一 import 本模块拿到 Repository，避免每个模块重复列实体；
 * 其他业务模块不要直接 import 这里的实体，改用对应模块 exports 的 service。
 */
@Module({
  exports: [TypeOrmModule],
  imports: [
    TypeOrmModule.forFeature([
      AgentArtifactEntity,
      AgentDefinitionEntity,
      AgentEvalCaseEntity,
      AgentFeedbackEntity,
      AgentMessageEntity,
      AgentModelEntity,
      AgentModelProviderEntity,
      AgentRunEntity,
      AgentSessionEntity,
      AgentSpanEntity,
      AgentToolEntity,
      AgentToolRevisionEntity,
      AgentUserMemoryEntity,
      MetricDefinitionEntity,
      MetricDefinitionRevisionEntity,
    ]),
  ],
})
export class AgentEntitiesModule {}
