import { Module } from '@nestjs/common';

import { AgentToolsModule } from '../../agent-tools/agent-tools.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentArtifactService } from '../artifact/artifact.service';
import { AgentStreamHub } from '../chat/stream-hub';
import { AgentQueryRewriterService } from '../context/query-rewriter.service';
import { AgentSummarizerService } from '../context/summarizer.service';
import { AgentQuotaService } from '../quota/agent-quota.service';
import { AgentRouterService } from '../router/agent-router.service';
import { AgentRuntimeService } from '../runtime/agent-runtime.service';
import { AgentModelFactory } from '../runtime/model-factory';
import { AgentSessionService } from '../session/agent-session.service';
import { AgentTraceService } from '../trace/trace.service';

/**
 * Agent 运行时底座：runtime、上下文、会话、路由、配额、trace、artifact、流式 hub。
 *
 * 只提供 service、不放 controller；定义、对话、模型、工具等 feature 模块
 * 通过 import 本模块拿到这些能力。
 */
@Module({
  exports: [
    AgentArtifactService,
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
  imports: [AgentEntitiesModule, AgentToolsModule],
  providers: [
    AgentArtifactService,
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
