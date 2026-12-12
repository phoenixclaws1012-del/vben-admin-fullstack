/**
 * Agent 域的接口类型集合。
 *
 * 只放类型：接口函数按子域拆在同目录其他文件，统一由 `index.ts` 汇总导出；
 * 页面一律从 `#/api/agent` 引入，不要直接指向子文件。
 */
import type {
  AgentArtifact,
  AgentDefinition,
  AgentDefinitionDeleteResult,
  AgentFeedback,
  AgentFeedbackListQuery,
  AgentFeedbackStatusInput,
  AgentFeedbackSubmitInput,
  AgentFeedbackSummary,
  AgentMessage,
  AgentMetricEvalCaseGenerateResult,
  AgentMetricImportIssue,
  AgentMetricImportResult,
  AgentMetricRevision,
  AgentMetricTable,
  AgentMetricUsageDashboard,
  AgentMetricUsageResult,
  AgentMetricYamlExport,
  AgentModel,
  AgentModelProvider,
  AgentModelReference,
  AgentRun,
  AgentRunListQuery,
  AgentRunSummary,
  AgentSession,
  AgentSpan,
  AgentStopResult,
  AgentToolItem,
  AgentToolRevision,
  AgentToolUsage,
  AgentToolUsageResult,
  MetricDefinition,
} from '@vben/contracts';
export namespace AgentApi {
  export type Definition = AgentDefinition;
  export type DefinitionDeleteResult = AgentDefinitionDeleteResult;
  export type Tool = AgentToolItem;
  export type ToolRevision = AgentToolRevision;
  export type ToolUsage = AgentToolUsage;
  export type ToolUsageResult = AgentToolUsageResult;
  export type Metric = MetricDefinition;
  export type MetricTable = AgentMetricTable;
  export type MetricUsage = AgentMetricUsageResult;
  export type MetricUsageDashboard = AgentMetricUsageDashboard;
  export type MetricEvalCaseGenerateResult = AgentMetricEvalCaseGenerateResult;
  export type MetricRevision = AgentMetricRevision;
  export type MetricImportIssue = AgentMetricImportIssue;
  export type MetricImportResult = AgentMetricImportResult;
  export type MetricYamlExport = AgentMetricYamlExport;
  export type Model = AgentModel;
  export type ModelReference = AgentModelReference;
  export type Provider = AgentModelProvider;
  export type Session = AgentSession;
  export type Message = AgentMessage;
  export type Run = AgentRun;
  export type Feedback = AgentFeedback;
  export type FeedbackListParams = AgentFeedbackListQuery;
  export type FeedbackStatusInput = AgentFeedbackStatusInput;
  export type FeedbackSubmitInput = AgentFeedbackSubmitInput;
  export type FeedbackSummary = AgentFeedbackSummary;
  export type RunListParams = AgentRunListQuery;
  export type RunSummary = AgentRunSummary;
  export type Span = AgentSpan;
  export type StopResult = AgentStopResult;
  export type ArtifactRecord = {
    id: string;
    type: AgentArtifact['type'];
    rowCount: null | number;
    payload: null | Record<string, unknown>;
    expiresAt: null | string;
    createTime: string;
  };
  export type ArtifactData = {
    columns: string[];
    rows: Record<string, unknown>[];
  };
  export type ModelInput = {
    capabilities?: Record<string, boolean>;
    contextWindow?: number;
    key?: string;
    maxOutput?: number;
    modelId: string;
    priceCachedIn?: number;
    priceIn?: number;
    priceOut?: number;
    providerId: string;
    status?: number;
  };
  export type ProviderInput = {
    apiKey?: string;
    baseUrl: string;
    code: string;
    enabled?: boolean;
    maxRetries?: number;
    name: string;
    timeoutMs?: number;
  };
  export type KnowledgeDocument = {
    aclScope: string;
    chunkCount: number;
    createdAt: string;
    fileId: null | string;
    fileUrl: null | string;
    id: string;
    lastError: null | string;
    ownerDeptId: null | string;
    sourceType: string;
    status: 'failed' | 'parsing' | 'pending' | 'ready';
    title: string;
    updatedAt: string;
    version: number;
  };
  export type KnowledgeChunk = {
    chunkId: string;
    content: string;
    headingPath: null | string;
    pageFrom: null | number;
    pageTo: null | number;
    seq: number;
    tokenCount: number;
  };
  /** 文档原件信息：文本类带正文，PDF 只带元信息，正文走 raw 接口 */
  export type KnowledgeSource = {
    fileName: string;
    kind: 'docx' | 'pdf' | 'text';
    mime: string;
    size: number;
    text: null | string;
    version: number;
  };
  export type KnowledgeHit = {
    chunkId: string;
    content: string;
    docTitle: string;
    documentId: string;
    headingPath: null | string;
    pageFrom: null | number;
    pageTo: null | number;
    score: number;
    seq: number;
    tokenCount: number;
    vectorScore?: number;
  };
  export type KnowledgeListParams = {
    keyword?: string;
    page?: number;
    pageSize?: number;
    status?: string;
  };
  /** Agent 变更记录（审计行）：before/after 为字段级 diff，已在后端脱敏 */
  export type AuditLog = {
    action: string;
    actorId: null | string;
    actorName: null | string;
    after: Record<string, unknown>;
    before: Record<string, unknown>;
    createdAt: string;
    id: string;
    ip: null | string;
    requestId: null | string;
    resourceId: null | string;
    resourceKey: null | string;
    resourceType: string;
  };
  export type AuditLogListParams = {
    action?: string;
    actorId?: string;
    endTime?: string;
    page?: number;
    pageSize?: number;
    resourceKey?: string;
    resourceType?: string;
    startTime?: string;
  };
}
