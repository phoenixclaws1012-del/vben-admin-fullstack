import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgentToolEntity } from '../agent-core/entities/agent-tool.entity';
import { MetricDefinitionEntity } from '../agent-core/entities/metric-definition.entity';
import { AuditModule } from '../audit/audit.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { MenuModule } from '../menu/menu.module';
import { MetricCatalogService } from './metric-catalog.service';
import { MetricPreviewService } from './metric-preview.service';
import { MetricValidationService } from './metric-validation.service';
import { ReadonlyQueryService } from './readonly-query.service';
import { ToolRegistryService } from './tool-registry.service';
import { ClarifyTool } from './tools/clarify.tool';
import { DescribeMetricTool } from './tools/describe-metric.tool';
import { QueryMetricTool } from './tools/query-metric.tool';
import { RenderChartTool } from './tools/render-chart.tool';
import { SearchKnowledgeTool } from './tools/search-knowledge.tool';
import { SearchMetricsTool } from './tools/search-metrics.tool';

/**
 * 工具模块：指标目录、只读查询与工具实现。
 *
 * 工具不含 Agent 业务，只依赖「运行上下文」，可被任意 Agent 复用。
 */
@Module({
  exports: [
    MetricCatalogService,
    MetricPreviewService,
    MetricValidationService,
    ReadonlyQueryService,
    ToolRegistryService,
  ],
  imports: [
    TypeOrmModule.forFeature([AgentToolEntity, MetricDefinitionEntity]),
    AuditModule,
    DataScopeModule,
    KnowledgeModule,
    MenuModule,
  ],
  providers: [
    ClarifyTool,
    DescribeMetricTool,
    MetricCatalogService,
    MetricPreviewService,
    MetricValidationService,
    QueryMetricTool,
    ReadonlyQueryService,
    RenderChartTool,
    SearchKnowledgeTool,
    SearchMetricsTool,
    ToolRegistryService,
  ],
})
export class AgentToolsModule {}
