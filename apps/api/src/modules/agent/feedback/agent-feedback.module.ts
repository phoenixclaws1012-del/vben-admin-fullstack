import { Module } from '@nestjs/common';

import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentCoreModule } from '../core/core.module';
import { AgentFeedbackController } from './agent-feedback.controller';
import { AgentFeedbackService } from './agent-feedback.service';

/**
 * 运行反馈：提交、运营列表与处理状态。
 *
 * 提交只依赖 trace 取本轮问题；列表的数据范围过滤走 DataScopeService。
 */
@Module({
  controllers: [AgentFeedbackController],
  imports: [AgentCoreModule, AgentEntitiesModule, DataScopeModule],
  providers: [AgentFeedbackService],
})
export class AgentFeedbackModule {}
