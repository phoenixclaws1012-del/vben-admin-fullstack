import { Module } from '@nestjs/common';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { MonitorController } from './monitor.controller';
import { MonitorService } from './monitor.service';

@Module({
  imports: [DataScopeModule],
  controllers: [MonitorController],
  providers: [MonitorService],
})
/** 服务监控模块：CPU、内存、磁盘、数据库与 Redis 状态。 */
export class MonitorModule {}
