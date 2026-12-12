import { Module } from '@nestjs/common';

import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentChatModule } from '../chat/chat.module';
import { AgentCoreModule } from '../core/core.module';
import { AgentTraceController } from './trace.controller';

/**
 * 运行记录接口：列表、汇总、链路、导出与重放入口。
 *
 * trace 落库在 `AgentCoreModule`，重放编排在 `AgentChatModule`，这里只挂 controller。
 */
@Module({
  controllers: [AgentTraceController],
  imports: [AgentChatModule, AgentCoreModule, DataScopeModule],
})
export class AgentTraceModule {}
