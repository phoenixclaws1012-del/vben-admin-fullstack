import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { MonitorService } from './monitor.service';

/**
 * 服务监控接口，只读。
 */
@ApiBearerAuth()
@ApiTags('系统-监控')
@Controller('system/monitor')
@UseGuards(DataScopeGuard)
export class MonitorController {
  constructor(private readonly monitor: MonitorService) {}

  /** 查询最近监控采样历史 */
  @ApiOperation({ summary: '查询监控采样历史' })
  @Get('history')
  @Permissions('System:Monitor:Server')
  @RequireGlobalScope()
  async history() {
    return this.monitor.history();
  }

  /** 查询服务器与依赖服务状态 */
  @ApiOperation({ summary: '查询服务监控' })
  @Get('server')
  @Permissions('System:Monitor:Server')
  @RequireGlobalScope()
  async server() {
    return this.monitor.snapshot();
  }
}
