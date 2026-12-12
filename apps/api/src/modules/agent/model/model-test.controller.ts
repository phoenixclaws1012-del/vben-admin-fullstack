import type { Request } from 'express';

import { Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../../common/decorators';
import { buildAuditContext } from '../../audit/audit-context';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import { AgentModelTestService } from './model-test.service';

/**
 * 模型连通性测试接口。
 *
 * 独立于配置 CRUD 的 controller：配置写入由 `config.controller.ts` 维护，
 * 这里只做一次只读探测，不读写业务数据。
 */
@ApiBearerAuth()
@ApiTags('Agent-配置')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentModelTestController {
  constructor(private readonly testService: AgentModelTestService) {}

  /** 测试指定模型所属供应商的连通性 */
  @ApiOperation({ summary: '模型连通性测试' })
  @Permissions('Agent:Model:Edit')
  @Post('model/:id/test')
  async testModel(@Param('id') id: string, @Req() request: Request) {
    return this.testService.test(id, buildAuditContext(request));
  }
}
