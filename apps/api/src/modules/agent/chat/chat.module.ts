import { Module } from '@nestjs/common';

import { AgentToolsModule } from '../../agent-tools/agent-tools.module';
import { DataScopeModule } from '../../data-scope/data-scope.module';
import { FilesModule } from '../../files/files.module';
import { KnowledgeModule } from '../../knowledge/knowledge.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentCoreModule } from '../core/core.module';
import { AgentDefinitionModule } from '../definition/definition.module';
import { AgentReplayService } from '../replay/agent-replay.service';
import { AgentAttachmentService } from './agent-attachment.service';
import { AgentChatController } from './chat.controller';
import { AgentChatService } from './chat.service';

/**
 * 对话：SSE 入口、附件、断线续流与运行重放。
 *
 * 重放依赖 ChatService，和对话放一起，由 `AgentTraceModule` 挂 controller。
 */
@Module({
  controllers: [AgentChatController],
  exports: [AgentChatService, AgentReplayService],
  imports: [
    AgentCoreModule,
    AgentDefinitionModule,
    AgentEntitiesModule,
    AgentToolsModule,
    DataScopeModule,
    FilesModule,
    KnowledgeModule,
  ],
  providers: [AgentAttachmentService, AgentChatService, AgentReplayService],
})
export class AgentChatModule {}
