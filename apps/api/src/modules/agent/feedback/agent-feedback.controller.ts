import type { AuthUser } from '../../../common/current-user.decorator';

import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../../common/current-user.decorator';
import { Permissions, ScopedList } from '../../../common/decorators';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import {
  AgentFeedbackQueryDto,
  SubmitAgentFeedbackDto,
  UpdateAgentFeedbackStatusDto,
} from '../dto/feedback.dto';
import { AgentFeedbackService } from './agent-feedback.service';

/**
 * 运行反馈接口。
 *
 * 提交是工作台能力（`Agent:Workspace:Use`）；列表、汇总与处理是运营能力
 * （`Agent:Run:List`）。列表按当前用户数据范围过滤，不额外开新权限码，
 * 避免反馈页与运行页出现两套授权口径。
 */
@ApiBearerAuth()
@ApiTags('Agent-运行反馈')
@Controller('agent/feedback')
@UseGuards(DataScopeGuard)
export class AgentFeedbackController {
  constructor(private readonly feedback: AgentFeedbackService) {}

  /** 反馈列表，按数据范围过滤 */
  @ApiOperation({ summary: '反馈列表' })
  @Get('list')
  @Permissions('Agent:Run:List')
  @ScopedList()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: AgentFeedbackQueryDto,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    return this.feedback.list(user, {
      agentKey: query.agentKey,
      endTime: query.endTime,
      page,
      pageSize,
      rating: query.rating,
      startTime: query.startTime,
      status: query.status,
    });
  }

  /** 提交或更新当前用户对一条 run 的反馈 */
  @ApiOperation({ summary: '提交运行反馈' })
  @Permissions('Agent:Workspace:Use')
  @Post()
  async submit(
    @CurrentUser() user: AuthUser,
    @Body() body: SubmitAgentFeedbackDto,
  ) {
    return this.feedback.submit(user, body);
  }

  /** 反馈汇总：好评率、待处理负反馈、原因分布 */
  @ApiOperation({ summary: '反馈汇总' })
  @Get('summary')
  @Permissions('Agent:Run:List')
  async summary(
    @CurrentUser() user: AuthUser,
    @Query() query: AgentFeedbackQueryDto,
  ) {
    return this.feedback.summary(user, {
      agentKey: query.agentKey,
      endTime: query.endTime,
      rating: query.rating,
      startTime: query.startTime,
      status: query.status,
    });
  }

  /** 标记反馈为已处理 / 已忽略，或重新打开 */
  @ApiOperation({ summary: '更新反馈处理状态' })
  @Permissions('Agent:Run:List')
  @Post(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateAgentFeedbackStatusDto,
  ) {
    return this.feedback.updateStatus(user, id, body);
  }
}
