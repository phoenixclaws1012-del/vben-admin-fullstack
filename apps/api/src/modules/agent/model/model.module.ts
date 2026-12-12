import { Module } from '@nestjs/common';

import { AuditModule } from '../../audit/audit.module';
import { DataScopeModule } from '../../data-scope/data-scope.module';
import { AgentEntitiesModule } from '../agent-entities.module';
import { AgentModelResolverService } from './model-resolver.service';
import { AgentModelTestController } from './model-test.controller';
import { AgentModelTestService } from './model-test.service';

/** 模型连通性测试：服务端解密密钥后请求供应商 `/models`。 */
@Module({
  controllers: [AgentModelTestController],
  exports: [AgentModelResolverService],
  imports: [AgentEntitiesModule, AuditModule, DataScopeModule],
  providers: [AgentModelResolverService, AgentModelTestService],
})
export class AgentModelModule {}
