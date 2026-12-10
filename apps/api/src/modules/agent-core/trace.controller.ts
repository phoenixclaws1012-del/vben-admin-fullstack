import type { AuthUser } from '../../common/current-user.decorator';

import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, ScopedList } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { AgentRunQueryDto } from './dto/agent-run-query.dto';
import { AgentTraceService } from './trace/trace.service';

/**
 * 运行记录接口。
 *
 * `run` 是 trace 的根，主键即 traceId；`spans` 返回树，
 * 前端用抽屉展示 run → agent → llm / tool 的耗时与用量。
 */
@ApiBearerAuth()
@ApiTags('Agent-运行记录')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentTraceController {
  constructor(private readonly trace: AgentTraceService) {}

  /** 我的运行记录 */
  @ApiOperation({ summary: '运行记录列表' })
  @Get('run/list')
  @Permissions('Agent:Run:List')
  @ScopedList()
  async list(@CurrentUser() user: AuthUser, @Query() query: AgentRunQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    return this.trace.listRuns(user.id, page, pageSize, {
      agentKey: query.agentKey,
      endTime: query.endTime,
      startTime: query.startTime,
      status: query.status,
    });
  }

  /** 链路树 */
  @ApiOperation({ summary: '运行链路树' })
  @Get('run/:id/spans')
  @Permissions('Agent:Run:List')
  async spans(@Param('id') id: string) {
    return this.trace.tree(id);
  }

  /** 运行记录汇总（与列表同一组筛选条件） */
  @ApiOperation({ summary: '运行记录汇总' })
  @Get('run/summary')
  @Permissions('Agent:Run:List')
  @ScopedList()
  async summary(
    @CurrentUser() user: AuthUser,
    @Query() query: AgentRunQueryDto,
  ) {
    return this.trace.summarizeRuns(user.id, {
      agentKey: query.agentKey,
      endTime: query.endTime,
      startTime: query.startTime,
      status: query.status,
    });
  }
}
