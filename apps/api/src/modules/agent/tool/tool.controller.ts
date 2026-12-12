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
import { GlobalList, Permissions } from '../../../common/decorators';
import { ToolReferenceService } from '../../agent-tools/tool-reference.service';
import { ToolTrialService } from '../../agent-tools/tool-trial.service';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import { AgentToolUsageService } from './tool-usage.service';

/**
 * 工具引用反查与试运行接口。
 *
 * 试运行只放开只读工具；干跑上下文不写库、不发消息，落库路径直接拦截。
 */
@ApiBearerAuth()
@ApiTags('Agent-工具')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentToolController {
  constructor(
    private readonly references: ToolReferenceService,
    private readonly trialService: ToolTrialService,
    private readonly usage: AgentToolUsageService,
  ) {}

  /** 工具被哪些 Agent 引用（draft + published） */
  @ApiOperation({ summary: '工具被哪些 Agent 引用' })
  @Get('tool/:id/references')
  @GlobalList()
  @Permissions('Agent:Tool:List')
  async listReferences(@Param('id') id: string) {
    const items = await this.references.listByToolId(id);
    return { items };
  }

  /** 工具试运行（仅只读工具，干跑上下文） */
  @ApiOperation({ summary: '工具试运行（只读）' })
  @Permissions('Agent:Tool:List')
  @Post('tool/:id/trial')
  async runTrial(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: { input: Record<string, unknown> },
  ) {
    return this.trialService.runById(id, user, body.input ?? {});
  }

  /** 工具近 N 天运行概况（只读聚合 tool span） */
  @ApiOperation({ summary: '工具运行概况' })
  @Get('tool/usage')
  @GlobalList()
  @Permissions('Agent:Tool:List')
  async toolUsage(@Query('days') days?: string) {
    return this.usage.summary(days ? Number(days) : undefined);
  }
}
