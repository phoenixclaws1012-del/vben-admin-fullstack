import type { Request } from 'express';

import type {
  AgentDefinitionDeleteResult,
  AgentEvalCase,
  AgentMetricEvalCaseGenerateResult,
  AgentMetricImportResult,
  AgentMetricPreviewInput,
  AgentMetricRevision,
  AgentMetricTable,
  AgentMetricUsageDashboard,
  AgentMetricUsageResult,
  AgentMetricYamlExport,
  AgentModelReference,
} from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';

import {
  BadRequestException,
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

import { CurrentUser } from '../../../common/current-user.decorator';
import { GlobalList, Permissions } from '../../../common/decorators';
import { MetricCatalogService } from '../../agent-tools/metric/metric-catalog.service';
import { MetricInsightsService } from '../../agent-tools/metric/metric-insights.service';
import { MetricPreviewService } from '../../agent-tools/metric/metric-preview.service';
import { MetricYamlService } from '../../agent-tools/metric/metric-yaml.service';
import { buildAuditContext } from '../../audit/audit-context';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import {
  CreateAgentDefinitionDto,
  CreateAgentModelDto,
  CreateAgentModelProviderDto,
  GenerateMetricEvalCasesDto,
  ImportMetricYamlDto,
  RollbackAgentToolDto,
  RollbackMetricDto,
  UpdateAgentDefinitionDto,
  UpdateAgentModelDto,
  UpdateAgentModelProviderDto,
  UpdateAgentToolDto,
  UpdateMetricDto,
  UpsertMetricDto,
} from '../dto/config.dto';
import { AgentEvalCaseEntity } from '../entities/agent-eval-case.entity';
import { AgentEvaluationService } from '../eval/agent-evaluation.service';
import { AgentConfigService } from './agent-config.service';
import { AgentDefinitionService } from './agent-definition.service';

/**
 * Agent 配置接口：定义、工具、指标、模型。
 *
 * 都是全局配置，列表标 `@GlobalList()`；写入按按钮权限码控制。
 */
@ApiBearerAuth()
@ApiTags('Agent-配置')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentConfigController {
  constructor(
    private readonly definitions: AgentDefinitionService,
    private readonly configService: AgentConfigService,
    private readonly evaluations: AgentEvaluationService,
    private readonly metrics: MetricCatalogService,
    private readonly metricInsights: MetricInsightsService,
    private readonly metricPreview: MetricPreviewService,
    private readonly metricYaml: MetricYamlService,
  ) {}

  /** 新增 Agent 定义 */
  @ApiOperation({ summary: '新增 Agent 定义' })
  @Permissions('Agent:Definition:Edit')
  @Post('definition')
  async createDefinition(
    @Body() body: CreateAgentDefinitionDto,
    @Req() request: Request,
  ) {
    const { tools, ...rest } = body;
    const created = await this.definitions.create(
      {
        ...rest,
        fallbackModel: body.fallbackModel ?? null,
        toolKeys: tools ?? [],
      },
      buildAuditContext(request),
    );
    return this.definitions.toDto(created);
  }

  /** 新增指标 */
  @ApiOperation({ summary: '新增指标' })
  @Permissions('Agent:Metric:Create')
  @Post('metric')
  async createMetric(@Body() body: UpsertMetricDto, @Req() request: Request) {
    return this.metrics.upsert(
      {
        ...body,
        dimensions: body.dimensions ?? [],
        status: body.status ?? 1,
        synonyms: body.synonyms ?? [],
        unit: body.unit ?? '',
      },
      buildAuditContext(request),
    );
  }

  /** 新增模型 */
  @ApiOperation({ summary: '新增模型' })
  @Permissions('Agent:Model:Create')
  @Post('model')
  async createModel(
    @Body() body: CreateAgentModelDto,
    @Req() request: Request,
  ) {
    const id = await this.configService.createModel(
      body,
      buildAuditContext(request),
    );
    return { id };
  }

  /** 新增供应商 */
  @ApiOperation({ summary: '新增模型供应商' })
  @Permissions('Agent:Model:Create')
  @Post('model/provider')
  async createProvider(
    @Body() body: CreateAgentModelProviderDto,
    @Req() request: Request,
  ) {
    const id = await this.configService.createProvider(
      body,
      buildAuditContext(request),
    );
    return { id };
  }

  /** 导出全部指标为 YAML */
  @ApiOperation({ summary: '导出指标 YAML' })
  @Get('metric/export/yaml')
  @GlobalList()
  @Permissions('Agent:Metric:List')
  async exportMetricYaml(): Promise<AgentMetricYamlExport> {
    return this.metricYaml.exportYaml();
  }

  /** 按指标生成评测用例：总量、分组、趋势各一条 */
  @ApiOperation({ summary: '按指标生成评测用例' })
  @Permissions('Agent:Definition:Edit')
  @Post('metric/:id/eval-cases')
  async generateMetricEvalCases(
    @Param('id') id: string,
    @Body() body: GenerateMetricEvalCasesDto,
    @Req() request: Request,
  ): Promise<AgentMetricEvalCaseGenerateResult> {
    const metric = await this.metrics.findById(id).catch(() => null);
    if (!metric) throw new NotFoundException('指标不存在');
    const result = await this.evaluations.createMetricCases(
      metric,
      body.agentKey,
      buildAuditContext(request),
    );
    return {
      ...result,
      items: result.items.map((row) => this.toEvalCaseDto(row)),
    };
  }

  /** 导入指标 YAML：默认只校验，dryRun=false 才写入 */
  @ApiOperation({ summary: '导入指标 YAML' })
  @Permissions('Agent:Metric:Edit')
  @Post('metric/import')
  async importMetricYaml(
    @Body() body: ImportMetricYamlDto,
    @Req() request: Request,
  ): Promise<AgentMetricImportResult> {
    return this.metricYaml.importYaml(
      body.content,
      buildAuditContext(request),
      {
        dryRun: body.dryRun !== false,
        overwrite: body.overwrite ?? false,
      },
    );
  }

  /** 定义列表 */
  @ApiOperation({ summary: 'Agent 定义列表' })
  @Get('definition/list')
  @GlobalList()
  @Permissions('Agent:Definition:List')
  async listDefinitions() {
    const rows = await this.definitions.listAll();
    return rows.map((row) => this.definitions.toDto(row));
  }

  /** 指标版本历史 */
  @ApiOperation({ summary: '指标版本历史' })
  @Get('metric/:id/revisions')
  @GlobalList()
  @Permissions('Agent:Metric:List')
  async listMetricRevisions(
    @Param('id') id: string,
  ): Promise<AgentMetricRevision[]> {
    return this.metrics.listRevisions(id);
  }

  /** 指标列表 */
  @ApiOperation({ summary: '指标列表' })
  @Get('metric/list')
  @GlobalList()
  @Permissions('Agent:Metric:List')
  async listMetrics() {
    const rows = await this.metrics.listAll();
    const counts = await this.evaluations.countCasesByMetrics(
      rows.map((row) => row.key),
    );
    return rows.map((row) => ({
      ...row,
      evalCaseCount: counts.get(row.key) ?? 0,
    }));
  }

  /** 已登记取数表：字段、维度与指标引用数；新增表仍需代码评审 */
  @ApiOperation({ summary: '已登记取数表' })
  @Get('metric/tables')
  @GlobalList()
  @Permissions('Agent:Metric:List')
  async listMetricTables(): Promise<AgentMetricTable[]> {
    return this.metricInsights.listTables();
  }

  /** 模型被引用的逐版本明细 */
  @ApiOperation({ summary: '模型引用明细' })
  @Get('model/:id/references')
  @GlobalList()
  @Permissions('Agent:Model:List')
  async listModelReferences(
    @Param('id') id: string,
  ): Promise<AgentModelReference[]> {
    return this.configService.listReferences(id);
  }

  /** 模型列表 */
  @ApiOperation({ summary: '模型列表' })
  @Get('model/list')
  @GlobalList()
  @Permissions('Agent:Model:List')
  async listModels() {
    return this.configService.listModels();
  }

  /** 供应商列表 */
  @ApiOperation({ summary: '模型供应商列表' })
  @Get('model/provider/list')
  @GlobalList()
  @Permissions('Agent:Model:List')
  async listProviders() {
    return this.configService.listProviders();
  }

  /** 工具配置历史版本 */
  @ApiOperation({ summary: '工具配置历史版本' })
  @Get('tool/:id/revisions')
  @GlobalList()
  @Permissions('Agent:Tool:List')
  async listToolRevisions(@Param('id') id: string) {
    return this.configService.listToolRevisions(id);
  }

  /** 工具列表 */
  @ApiOperation({ summary: '工具列表' })
  @Get('tool/list')
  @GlobalList()
  @Permissions('Agent:Tool:List')
  async listTools() {
    return this.configService.listTools();
  }

  /** 指标近 7 天取数次数 */
  @ApiOperation({ summary: '指标运行概况' })
  @Get('metric/usage')
  @GlobalList()
  @Permissions('Agent:Metric:List')
  async metricUsage(): Promise<AgentMetricUsageResult> {
    return this.metricInsights.usage();
  }

  /** 指标调用看板：总量、活跃指标、趋势与 Top */
  @ApiOperation({ summary: '指标调用看板' })
  @Get('metric/usage/dashboard')
  @GlobalList()
  @Permissions('Agent:Metric:List')
  async metricUsageDashboard(
    @Query('days') days?: string,
  ): Promise<AgentMetricUsageDashboard> {
    return this.metricInsights.dashboard(days);
  }

  /** 指标试算：上线前用只读池跑一次，SQL 由指标定义拼出，不接收用户 SQL */
  @ApiOperation({ summary: '指标试算' })
  @Permissions('Agent:Metric:Edit')
  @Post('metric/:id/test')
  async previewMetric(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: AgentMetricPreviewInput,
    @Req() request: Request,
  ) {
    return this.metricPreview.preview(
      id,
      user,
      body,
      buildAuditContext(request),
    );
  }

  /** 发布指定版本 */
  @ApiOperation({ summary: '发布 Agent 定义' })
  @Permissions('Agent:Definition:Publish')
  @Post('definition/:id/publish')
  async publishDefinition(@Param('id') id: string, @Req() request: Request) {
    const published = await this.definitions.publish(
      id,
      buildAuditContext(request),
    );
    return this.definitions.toDto(published);
  }

  /** 删除同一 Agent key 的全部版本（已发布版本需先下线） */
  @ApiOperation({ summary: '删除 Agent 全部版本' })
  @Delete('definition/:id/versions')
  @Permissions('Agent:Definition:Edit')
  async removeAllDefinitionVersions(
    @Param('id') id: string,
    @Req() request: Request,
  ): Promise<AgentDefinitionDeleteResult> {
    return this.definitions.removeAllVersions(id, buildAuditContext(request));
  }

  /** 删除指定定义版本（已发布版本需先下线） */
  @ApiOperation({ summary: '删除 Agent 定义版本' })
  @Delete('definition/:id')
  @Permissions('Agent:Definition:Edit')
  async removeDefinition(@Param('id') id: string, @Req() request: Request) {
    await this.definitions.remove(id, buildAuditContext(request));
    return { id };
  }

  /** 删除指标 */
  @ApiOperation({ summary: '删除指标' })
  @Delete('metric/:id')
  @Permissions('Agent:Metric:Delete')
  async removeMetric(@Param('id') id: string, @Req() request: Request) {
    const metric = await this.metrics.findById(id).catch(() => null);
    if (!metric) throw new NotFoundException('指标不存在');
    await this.evaluations.assertMetricDeletable(metric.key);
    await this.metrics.remove(id, buildAuditContext(request));
    return { id };
  }

  /** 删除模型 */
  @ApiOperation({ summary: '删除模型' })
  @Delete('model/:id')
  @Permissions('Agent:Model:Delete')
  async removeModel(@Param('id') id: string, @Req() request: Request) {
    await this.configService.deleteModel(id, buildAuditContext(request));
    return { id };
  }

  /** 回滚指标版本：复制历史快照生成新版本 */
  @ApiOperation({ summary: '回滚指标版本' })
  @Permissions('Agent:Metric:Edit')
  @Post('metric/:id/rollback')
  async rollbackMetric(
    @Param('id') id: string,
    @Body() body: RollbackMetricDto,
    @Req() request: Request,
  ) {
    return this.metrics.rollback(
      id,
      body.version,
      buildAuditContext(request),
      body.changeNote,
    );
  }

  /** 回滚工具配置版本 */
  @ApiOperation({ summary: '回滚工具配置版本' })
  @Permissions('Agent:Tool:Edit')
  @Post('tool/:id/rollback')
  async rollbackTool(
    @Param('id') id: string,
    @Body() body: RollbackAgentToolDto,
    @Req() request: Request,
  ) {
    await this.configService.rollbackTool(
      id,
      body.version,
      buildAuditContext(request),
      body.force ?? false,
      body.changeNote,
    );
    return { id };
  }

  /** 下线指定版本：同 key 的已发布版本转回草稿 */
  @ApiOperation({ summary: '下线 Agent 定义' })
  @Permissions('Agent:Definition:Edit')
  @Post('definition/:id/unpublish')
  async unpublishDefinition(@Param('id') id: string, @Req() request: Request) {
    const row = await this.definitions.unpublish(
      id,
      buildAuditContext(request),
    );
    return this.definitions.toDto(row);
  }

  /** 更新定义 */
  @ApiOperation({ summary: '更新 Agent 定义' })
  @Permissions('Agent:Definition:Edit')
  @Put('definition/:id')
  async updateDefinition(
    @Param('id') id: string,
    @Body() body: UpdateAgentDefinitionDto,
    @Req() request: Request,
  ) {
    const patch = Object.fromEntries(
      Object.entries({
        description: body.description,
        fallbackModel: body.fallbackModel,
        maxSteps: body.maxSteps,
        model: body.model,
        name: body.name,
        permissionScope: body.permissionScope,
        routingKeywords: body.routingKeywords,
        systemPrompt: body.systemPrompt,
        timeoutMs: body.timeoutMs,
        tokenBudget: body.tokenBudget,
        toolKeys: body.tools,
      }).filter(([, value]) => value !== undefined),
    ) as Parameters<AgentDefinitionService['update']>[1];
    const updated = await this.definitions.update(
      id,
      patch,
      buildAuditContext(request),
    );
    return this.definitions.toDto(updated);
  }

  /** 更新指标 */
  @ApiOperation({ summary: '更新指标' })
  @Permissions('Agent:Metric:Edit')
  @Put('metric/:id')
  async updateMetric(
    @Param('id') id: string,
    @Body() body: UpdateMetricDto,
    @Req() request: Request,
  ) {
    const existing = await this.metrics.findById(id).catch(() => null);
    if (!existing) throw new NotFoundException('指标不存在');
    if (body.key && body.key !== existing.key) {
      throw new BadRequestException('指标 key 不允许修改，请新建指标');
    }
    return this.metrics.upsert(
      {
        aggregation: existing.aggregation,
        dimensions: existing.dimensions,
        expression: existing.expression,
        filters: existing.filters,
        key: existing.key,
        measure: existing.measure,
        name: body.name ?? existing.name,
        sourceTable: body.sourceTable ?? existing.sourceTable,
        status: body.status ?? existing.status,
        synonyms: existing.synonyms,
        timeField: body.timeField ?? existing.timeField,
        unit: body.unit ?? existing.unit,
        ...body,
      },
      buildAuditContext(request),
    );
  }

  /** 更新模型 */
  @ApiOperation({ summary: '更新模型' })
  @Permissions('Agent:Model:Edit')
  @Put('model/:id')
  async updateModel(
    @Param('id') id: string,
    @Body() body: UpdateAgentModelDto,
    @Req() request: Request,
  ) {
    await this.configService.updateModel(id, body, buildAuditContext(request));
    return { id };
  }

  /** 更新供应商 */
  @ApiOperation({ summary: '更新模型供应商' })
  @Permissions('Agent:Model:Edit')
  @Put('model/provider/:id')
  async updateProvider(
    @Param('id') id: string,
    @Body() body: UpdateAgentModelProviderDto,
    @Req() request: Request,
  ) {
    await this.configService.updateProvider(
      id,
      body,
      buildAuditContext(request),
    );
    return { id };
  }

  /** 更新工具 */
  @ApiOperation({ summary: '更新工具' })
  @Permissions('Agent:Tool:Edit')
  @Put('tool/:id')
  async updateTool(
    @Param('id') id: string,
    @Body() body: UpdateAgentToolDto,
    @Req() request: Request,
  ) {
    await this.configService.updateTool(
      id,
      body,
      buildAuditContext(request),
      body.force ?? false,
    );
  }

  /** 评测用例实体转契约对象 */
  private toEvalCaseDto(row: AgentEvalCaseEntity): AgentEvalCase {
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
