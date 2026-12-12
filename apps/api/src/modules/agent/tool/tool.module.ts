import { Module } from '@nestjs/common';

import { AgentToolsModule } from '../../agent-tools/agent-tools.module';
import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentToolController } from './tool.controller';

/**
 * 工具接口：列表、引用查询与只读试运行。
 *
 * 工具实现、引用与试运行逻辑都在 `modules/agent-tools`，这里只挂 controller。
 */
@Module({
  controllers: [AgentToolController],
  imports: [AgentToolsModule, DataScopeModule],
})
export class AgentToolModule {}
