import type { Response } from 'express';

import type { AuthUser } from '../../../common/current-user.decorator';

import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../../common/current-user.decorator';
import { Permissions, ScopedList, SkipWrap } from '../../../common/decorators';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import { AgentRunQueryDto } from '../dto/agent-run-query.dto';
import { AgentReplayService } from '../replay/agent-replay.service';
import { formatExportFilename } from './run-export.util';
import { AgentTraceService } from './trace.service';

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
  constructor(
    private readonly trace: AgentTraceService,
    private readonly replayService: AgentReplayService,
  ) {}

  /** 全量导出匹配的运行记录（CSV，不分页） */
  @ApiOperation({ summary: '运行记录全量导出（CSV）' })
  @Get('run/export')
  @Permissions('Agent:Run:List')
  @ScopedList()
  @SkipWrap()
  async exportCsv(
    @CurrentUser() user: AuthUser,
    @Query() query: AgentRunQueryDto,
    @Res() response: Response,
  ): Promise<void> {
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${formatExportFilename()}"`,
    );
    await this.trace.streamExportRuns(
      user.id,
      {
        agentKey: query.agentKey,
        endTime: query.endTime,
        failedSpanOnly: query.failedSpanOnly,
        startTime: query.startTime,
        status: query.status,
      },
      response,
    );
  }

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
      failedSpanOnly: query.failedSpanOnly,
      startTime: query.startTime,
      status: query.status,
    });
  }

  /**
   * 重放一条历史运行记录。
   *
   * 权限选择：重放等价于替用户发起一次真实对话，会产生模型与工具调用，
   * 门槛不低于开新会话，因此复用 `Agent:Workspace:Use`（与 `POST /agent/chat`
   * 同一权限码）；`Agent:Run:List` 是只读权限，门槛太低，不作为重放权限。
   */
  @ApiOperation({ summary: '重放运行记录' })
  @Permissions('Agent:Workspace:Use')
  @Post('run/:id/replay')
  async replay(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.replayService.replay(user, id);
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
      failedSpanOnly: query.failedSpanOnly,
      startTime: query.startTime,
      status: query.status,
    });
  }
}
