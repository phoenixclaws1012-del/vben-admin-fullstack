import { Module } from '@nestjs/common';

import { AgentEntitiesModule } from '../agent/agent-entities.module';
import { AuditModule } from '../audit/audit.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { MenuModule } from '../menu/menu.module';
import { MetricCatalogService } from './metric-catalog.service';
import { MetricInsightsService } from './metric-insights.service';
import { MetricPreviewService } from './metric-preview.service';
import { MetricValidationService } from './metric-validation.service';
import { MetricYamlService } from './metric-yaml.service';
import { ReadonlyQueryService } from './readonly-query.service';
import { ToolReferenceService } from './tool-reference.service';
import { ToolRegistryService } from './tool-registry.service';
import { ToolTrialService } from './tool-trial.service';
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
    MetricInsightsService,
    MetricPreviewService,
    MetricValidationService,
    MetricYamlService,
    ReadonlyQueryService,
    ToolReferenceService,
    ToolRegistryService,
    ToolTrialService,
  ],
  imports: [
    AgentEntitiesModule,
    AuditModule,
    DataScopeModule,
    KnowledgeModule,
    MenuModule,
  ],
  providers: [
    ClarifyTool,
    DescribeMetricTool,
    MetricCatalogService,
    MetricInsightsService,
    MetricPreviewService,
    MetricValidationService,
    MetricYamlService,
    QueryMetricTool,
    ReadonlyQueryService,
    RenderChartTool,
    SearchKnowledgeTool,
    SearchMetricsTool,
    ToolReferenceService,
    ToolRegistryService,
    ToolTrialService,
  ],
})
export class AgentToolsModule {}
