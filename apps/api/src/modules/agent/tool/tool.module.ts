import { Module } from '@nestjs/common';

import { AgentToolsModule } from '../../agent-tools/agent-tools.module';
import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentToolUsageService } from './tool-usage.service';
import { AgentToolController } from './tool.controller';

/**
 * 工具接口：列表、引用查询、只读试运行与运行概况。
 *
 * 工具实现、引用与试运行逻辑都在 `modules/agent-tools`，这里只挂 controller
 * 与基于 span 的只读统计。
 */
@Module({
  controllers: [AgentToolController],
  imports: [AgentEntitiesModule, AgentToolsModule, DataScopeModule],
  providers: [AgentToolUsageService],
})
export class AgentToolModule {}
