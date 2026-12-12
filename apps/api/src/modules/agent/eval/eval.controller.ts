import type { Request } from 'express';

import type { AgentEvalCase } from '@vben/contracts';

import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { GlobalList, Permissions } from '../../../common/decorators';
import { buildAuditContext } from '../../audit/audit-context';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import { AgentDefinitionService } from '../definition/agent-definition.service';
import {
  AgentEvalCaseQueryDto,
  CreateAgentEvalCaseDto,
  RunEvalDto,
  UpdateAgentEvalCaseDto,
} from '../dto/eval.dto';
import { AgentEvalCaseEntity } from '../entities/agent-eval-case.entity';
import { AgentEvaluationService } from './agent-evaluation.service';

/**
 * 评测用例接口：按 Agent key 维护 golden set，并支持手动跑一次评测。
 *
 * 权限沿用定义页：列表 / 评测用 `Agent:Definition:List`，增删改用
 * `Agent:Definition:Edit`；`eval/run` 只调用现有 evaluate()，不改定义状态、
 * 也不触碰发布门槛常量。
 */
@ApiBearerAuth()
@ApiTags('Agent-评测用例')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentEvalController {
  constructor(
    private readonly definitions: AgentDefinitionService,
    private readonly evaluations: AgentEvaluationService,
  ) {}

  /** 新增用例 */
  @ApiOperation({ summary: '新增评测用例' })
  @Permissions('Agent:Definition:Edit')
  @Post('eval/case')
  async createCase(
    @Body() body: CreateAgentEvalCaseDto,
    @Req() request: Request,
  ) {
    const saved = await this.evaluations.createCase(
      {
        agentKey: body.agentKey,
        enabled: body.enabled,
        expected: body.expected,
        input: body.input,
        tags: body.tags,
      },
      buildAuditContext(request),
    );
    return this.toDto(saved);
  }

  /** 用例列表 */
  @ApiOperation({ summary: '评测用例列表' })
  @Get('eval/case/list')
  @GlobalList()
  @Permissions('Agent:Definition:List')
  async listCases(@Query() query: AgentEvalCaseQueryDto) {
    const { items, total } = await this.evaluations.listCases(query.agentKey);
    return { items: items.map((row) => this.toDto(row)), total };
  }

  /** 删除用例 */
  @ApiOperation({ summary: '删除评测用例' })
  @Delete('eval/case/:id')
  @Permissions('Agent:Definition:Edit')
  async removeCase(@Param('id') id: string, @Req() request: Request) {
    return this.evaluations.removeCase(id, buildAuditContext(request));
  }

  /** 立即评测：只跑一次 evaluate()，不修改定义状态 */
  @ApiOperation({ summary: '立即评测' })
  @Permissions('Agent:Definition:List')
  @Post('eval/run')
  async run(@Body() body: RunEvalDto) {
    const definition = await this.definitions.findById(body.definitionId);
    if (!definition) throw new NotFoundException('Agent 定义不存在');
    return this.evaluations.evaluate(definition);
  }

  /** 更新用例（不允许改 agentKey） */
  @ApiOperation({ summary: '更新评测用例' })
  @Permissions('Agent:Definition:Edit')
  @Put('eval/case/:id')
  async updateCase(
    @Param('id') id: string,
    @Body() body: UpdateAgentEvalCaseDto,
    @Req() request: Request,
  ) {
    const saved = await this.evaluations.updateCase(
      id,
      {
        enabled: body.enabled,
        expected: body.expected,
        input: body.input,
        tags: body.tags,
      },
      buildAuditContext(request),
    );
    return this.toDto(saved);
  }

  /**
   * 实体转契约对象：expected 取 expectedMetrics，createTime 取 createdAt。
   *
   * @param row 用例实体
   */
  private toDto(row: AgentEvalCaseEntity): AgentEvalCase {
    return {
      agentKey: row.agentKey,
      createTime: row.createdAt.toISOString(),
      enabled: row.enabled,
      expected: row.expectedMetrics ?? [],
      id: row.id,
      input: row.input,
      tags: row.tags ?? [],
    };
  }
}
