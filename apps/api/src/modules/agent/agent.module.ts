import { Module } from '@nestjs/common';

import { AgentChatModule } from './chat/chat.module';
import { AgentCoreModule } from './core/core.module';
import { AgentDefinitionModule } from './definition/definition.module';
import { AgentEvalModule } from './eval/eval.module';
import { AgentFeedbackModule } from './feedback/agent-feedback.module';
import { AgentModelModule } from './model/model.module';
import { AgentToolModule } from './tool/tool.module';
import { AgentTraceModule } from './trace/trace.module';

/**
 * Agent 域入口模块。
 *
 * 本身不提供 provider，只汇总各 feature 模块；对外再导出 `AgentCoreModule`
 * （runtime / trace / artifact 等能力）与 `AgentDefinitionModule`（定义与评测），
 * 其他业务域需要时 import 本模块即可注入，不要直接引 feature 子模块。
 */
@Module({
  exports: [AgentCoreModule, AgentDefinitionModule],
  imports: [
    AgentCoreModule,
    AgentDefinitionModule,
    AgentChatModule,
    AgentEvalModule,
    AgentFeedbackModule,
    AgentTraceModule,
    AgentModelModule,
    AgentToolModule,
  ],
})
export class AgentModule {}
