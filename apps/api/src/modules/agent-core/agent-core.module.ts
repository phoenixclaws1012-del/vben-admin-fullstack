import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgentToolsModule } from '../agent-tools/agent-tools.module';
import { ToolReferenceService } from '../agent-tools/tool-reference.service';
import { ToolTrialService } from '../agent-tools/tool-trial.service';
import { AuditModule } from '../audit/audit.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { FilesModule } from '../files/files.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { AgentConfigService } from './agent-config.service';
import { AgentDefinitionService } from './agent-definition.service';
import { AgentArtifactService } from './artifact.service';
import { AgentAttachmentService } from './chat/agent-attachment.service';
import { AgentChatController } from './chat/chat.controller';
import { AgentChatService } from './chat/chat.service';
import { AgentStreamHub } from './chat/stream-hub';
import { AgentConfigController } from './config.controller';
import { AgentQueryRewriterService } from './context/query-rewriter.service';
import { AgentSummarizerService } from './context/summarizer.service';
import { AgentArtifactEntity } from './entities/agent-artifact.entity';
import { AgentDefinitionEntity } from './entities/agent-definition.entity';
import { AgentEvalCaseEntity } from './entities/agent-eval-case.entity';
import { AgentMessageEntity } from './entities/agent-message.entity';
import { AgentModelProviderEntity } from './entities/agent-model-provider.entity';
import { AgentModelEntity } from './entities/agent-model.entity';
import { AgentRunEntity } from './entities/agent-run.entity';
import { AgentSessionEntity } from './entities/agent-session.entity';
import { AgentSpanEntity } from './entities/agent-span.entity';
import { AgentToolEntity } from './entities/agent-tool.entity';
import { AgentUserMemoryEntity } from './entities/agent-user-memory.entity';
import { MetricDefinitionEntity } from './entities/metric-definition.entity';
import { AgentEvalController } from './eval.controller';
import { AgentEvaluationService } from './eval/agent-evaluation.service';
import { AgentModelTestController } from './model-test.controller';
import { AgentModelTestService } from './model/model-test.service';
import { AgentQuotaService } from './quota/agent-quota.service';
import { AgentReplayService } from './replay/agent-replay.service';
import { AgentRouterService } from './router/agent-router.service';
import { AgentRuntimeService } from './runtime/agent-runtime.service';
import { AgentModelFactory } from './runtime/model-factory';
import { AgentSessionService } from './session/agent-session.service';
import { AgentToolController } from './tool.controller';
import { AgentTraceController } from './trace.controller';
import { AgentTraceService } from './trace/trace.service';

/**
 * Agent 核心模块。
 *
 * 只放会话、上下文、runtime、路由与 trace；工具实现与指标查询在
 * `AgentToolsModule`。Agent 本身是配置记录，这里没有按 Agent 拆的模块。
 */
@Module({
  controllers: [
    AgentChatController,
    AgentConfigController,
    AgentEvalController,
    AgentModelTestController,
    AgentToolController,
    AgentTraceController,
  ],
  exports: [AgentArtifactService, AgentDefinitionService, AgentTraceService],
  imports: [
    AuditModule,
    AgentToolsModule,
    DataScopeModule,
    FilesModule,
    KnowledgeModule,
    TypeOrmModule.forFeature([
      AgentArtifactEntity,
      AgentDefinitionEntity,
      AgentEvalCaseEntity,
      AgentMessageEntity,
      AgentModelEntity,
      AgentModelProviderEntity,
      AgentRunEntity,
      AgentSessionEntity,
      AgentSpanEntity,
      AgentToolEntity,
      AgentUserMemoryEntity,
      MetricDefinitionEntity,
    ]),
  ],
  providers: [
    AgentArtifactService,
    AgentAttachmentService,
    AgentModelTestService,
    AgentReplayService,
    ToolReferenceService,
    ToolTrialService,
    AgentChatService,
    AgentConfigService,
    AgentDefinitionService,
    AgentEvaluationService,
    AgentModelFactory,
    AgentQueryRewriterService,
    AgentQuotaService,
    AgentRouterService,
    AgentRuntimeService,
    AgentSessionService,
    AgentStreamHub,
    AgentSummarizerService,
    AgentTraceService,
  ],
})
export class AgentCoreModule {}
