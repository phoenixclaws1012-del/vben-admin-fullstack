import type {
  AgentArtifact,
  AgentDefinition,
  AgentDefinitionDeleteResult,
  AgentEvalCase,
  AgentEvalCaseInput,
  AgentEvalReport,
  AgentMessage,
  AgentMetricPreviewInput,
  AgentMetricPreviewResult,
  AgentModel,
  AgentModelProvider,
  AgentModelReference,
  AgentModelTestResult,
  AgentRun,
  AgentRunListQuery,
  AgentRunReplayResult,
  AgentRunSummary,
  AgentSession,
  AgentSpan,
  AgentStopResult,
  AgentToolItem,
  AgentToolReference,
  AgentToolTrialResult,
  MetricDefinition,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace AgentApi {
  export type Definition = AgentDefinition;
  export type DefinitionDeleteResult = AgentDefinitionDeleteResult;
  export type Tool = AgentToolItem;
  export type Metric = MetricDefinition;
  export type Model = AgentModel;
  export type ModelReference = AgentModelReference;
  export type Provider = AgentModelProvider;
  export type Session = AgentSession;
  export type Message = AgentMessage;
  export type Run = AgentRun;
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

/** 定义列表（含所有版本） */
export function getDefinitionList() {
  return requestClient.get<AgentApi.Definition[]>('/agent/definition/list');
}

/** 新增定义 */
export function createDefinition(
  data: Partial<AgentApi.Definition> & {
    key: string;
    tools?: string[];
  },
) {
  return requestClient.post<AgentApi.Definition>('/agent/definition', data);
}

/** 更新定义 */
export function updateDefinition(
  id: string,
  data: Partial<AgentApi.Definition> & { tools?: string[] },
) {
  return requestClient.put<AgentApi.Definition>(
    `/agent/definition/${id}`,
    data,
  );
}

/** 发布版本 */
export function publishDefinition(id: string) {
  return requestClient.post<AgentApi.Definition>(
    `/agent/definition/${id}/publish`,
  );
}

/** 工具列表 */
export function getToolList() {
  return requestClient.get<AgentApi.Tool[]>('/agent/tool/list');
}

/** 更新工具 */
export function updateTool(
  id: string,
  data: { description?: string; enabled?: boolean },
) {
  return requestClient.put(`/agent/tool/${id}`, data);
}

/** 指标列表 */
export function getMetricList() {
  return requestClient.get<AgentApi.Metric[]>('/agent/metric/list');
}

/** 新增指标 */
export function createMetric(data: Partial<AgentApi.Metric>) {
  return requestClient.post<AgentApi.Metric>('/agent/metric', data);
}

/** 更新指标 */
export function updateMetric(id: string, data: Partial<AgentApi.Metric>) {
  return requestClient.put<AgentApi.Metric>(`/agent/metric/${id}`, data);
}

/** 删除指标 */
export function deleteMetric(id: string) {
  return requestClient.delete(`/agent/metric/${id}`);
}

/** 模型列表 */
export function getModelList() {
  return requestClient.get<AgentApi.Model[]>('/agent/model/list');
}

/** 供应商列表 */
export function getProviderList() {
  return requestClient.get<AgentApi.Provider[]>('/agent/model/provider/list');
}

/** 新增模型 */
export function createModel(data: AgentApi.ModelInput) {
  return requestClient.post<{ id: string }>('/agent/model', data);
}

/** 更新模型 */
export function updateModel(id: string, data: Partial<AgentApi.Model>) {
  return requestClient.put(`/agent/model/${id}`, data);
}

/**
 * 删除模型（物理删除）。
 *
 * 被任一 Agent 定义（含草稿与已发布，主模型或兜底模型）引用时，
 * 后端返回 422，`details.agents` 是被引用的逐版本对象数组（AgentModelReference）。
 */
export function deleteModel(id: string) {
  return requestClient.delete<{ id: string }>(`/agent/model/${id}`);
}

/** 新增供应商 */
export function createProvider(data: AgentApi.ProviderInput) {
  return requestClient.post<{ id: string }>('/agent/model/provider', data);
}

/** 更新供应商 */
export function updateProvider(
  id: string,
  data: Partial<AgentApi.ProviderInput>,
) {
  return requestClient.put(`/agent/model/provider/${id}`, data);
}

/** 我的会话 */
export function getSessionList(params: Recordable<any>) {
  return requestClient.get<{ items: AgentApi.Session[]; total: number }>(
    '/agent/session/list',
    { params },
  );
}

/** 会话消息 */
export function getSessionMessages(sessionId: string) {
  return requestClient.get<{ items: AgentApi.Message[]; total: number }>(
    `/agent/session/${sessionId}/messages`,
  );
}

/** 停止生成 */
export function stopAgent(sessionId: string, runId?: string) {
  return requestClient.post<AgentApi.StopResult>(
    `/agent/chat/${sessionId}/stop`,
    { runId },
  );
}

/** 运行记录 */
export function getRunList(params: AgentApi.RunListParams) {
  return requestClient.get<{ items: AgentApi.Run[]; total: number }>(
    '/agent/run/list',
    { params },
  );
}

/** 运行记录汇总，与列表同一组筛选条件 */
export function getRunSummary(params: AgentApi.RunListParams) {
  return requestClient.get<AgentApi.RunSummary>('/agent/run/summary', {
    params,
  });
}

/** 链路树 */
export function getRunSpans(runId: string) {
  return requestClient.get<AgentApi.Span[]>(`/agent/run/${runId}/spans`);
}

/** artifact 全量数据 */
export function getArtifact(id: string) {
  return requestClient.get<AgentApi.ArtifactData>(`/agent/artifact/${id}`);
}

/** 工作台附件元信息 */
export interface AgentAttachmentMeta {
  ext: string;
  id: string;
  kind: 'document' | 'image';
  mime: string;
  name: string;
  size: number;
  url: string;
}

/** 工作台附件上传 */
export function uploadAgentAttachment(file: File) {
  return requestClient.upload<AgentAttachmentMeta>('/agent/attachment/upload', {
    file,
  });
}

/** 知识库文档列表 */
export function getKnowledgeList(params: AgentApi.KnowledgeListParams) {
  return requestClient.get<{
    items: AgentApi.KnowledgeDocument[];
    total: number;
  }>('/agent/knowledge/list', { params });
}

/** 上传知识库文档 */
export function uploadKnowledge(
  file: File,
  data: { aclScope?: string; title?: string },
) {
  return requestClient.upload<AgentApi.KnowledgeDocument>(
    '/agent/knowledge/upload',
    { ...data, file },
  );
}

/** 重建知识库文档 */
export function reindexKnowledge(id: string) {
  return requestClient.post<{ queued: boolean }>(
    `/agent/knowledge/${id}/reindex`,
  );
}

/** 删除知识库文档 */
export function deleteKnowledge(id: string) {
  return requestClient.delete(`/agent/knowledge/${id}`);
}

/** 知识库文档详情 */
export function getKnowledgeDocument(id: string) {
  return requestClient.get<{
    aclScope: string;
    fileUrl: null | string;
    id: string;
    status: AgentApi.KnowledgeDocument['status'];
    title: string;
    version: number;
  }>(`/agent/knowledge/${id}`);
}

/** 知识库文档切片，用于页面内预览原文 */
export function getKnowledgeChunks(id: string) {
  return requestClient.get<AgentApi.KnowledgeChunk[]>(
    `/agent/knowledge/${id}/chunks`,
  );
}

/** 知识库文档原件信息 */
export function getKnowledgeSource(id: string) {
  return requestClient.get<AgentApi.KnowledgeSource>(
    `/agent/knowledge/${id}/source`,
  );
}

/** 知识库文档原件字节，用于 PDF 内嵌与下载 */
export function getKnowledgeSourceBlob(id: string) {
  return requestClient.get<Blob>(`/agent/knowledge/${id}/source/raw`, {
    responseType: 'blob',
  });
}

/** 知识库检索测试 */
export function searchKnowledge(query: string, topK?: number) {
  return requestClient.post<{
    items: AgentApi.KnowledgeHit[];
    total: number;
  }>('/agent/knowledge/search', { query, topK });
}

/** 评测用例列表（按 Agent key） */
export function getEvalCaseList(agentKey: string) {
  return requestClient.get<{ items: AgentEvalCase[]; total: number }>(
    '/agent/eval/case/list',
    { params: { agentKey } },
  );
}

/** 新增评测用例 */
export function createEvalCase(
  data: AgentEvalCaseInput & { agentKey: string },
) {
  return requestClient.post<AgentEvalCase>('/agent/eval/case', data);
}

/** 更新评测用例 */
export function updateEvalCase(id: string, data: AgentEvalCaseInput) {
  return requestClient.put<AgentEvalCase>(`/agent/eval/case/${id}`, data);
}

/** 删除评测用例 */
export function deleteEvalCase(id: string) {
  return requestClient.delete<{ id: string }>(`/agent/eval/case/${id}`);
}

/** 对指定定义立即跑一次评测，不改发布状态 */
export function runEval(definitionId: string) {
  return requestClient.post<AgentEvalReport>('/agent/eval/run', {
    definitionId,
  });
}

/** 删除单个定义版本（已发布版本会被后端拒绝） */
export function deleteDefinition(id: string) {
  return requestClient.delete<{ id: string }>(`/agent/definition/${id}`);
}

/** 删除同一 key 的全部版本（存在已发布版本或运行中会话会被后端拒绝） */
export function deleteDefinitionVersions(id: string) {
  return requestClient.delete<AgentApi.DefinitionDeleteResult>(
    `/agent/definition/${id}/versions`,
  );
}

/** 下线：把该 key 的已发布版本转回草稿 */
export function unpublishDefinition(id: string) {
  return requestClient.post<AgentDefinition>(
    `/agent/definition/${id}/unpublish`,
  );
}

/** 工具被哪些 Agent 引用 */
export function getToolReferences(id: string) {
  return requestClient.get<{ items: AgentToolReference[] }>(
    `/agent/tool/${id}/references`,
  );
}

/** 模型被哪些 Agent 版本引用（主模型或兜底模型，逐版本明细） */
export function getModelReferences(id: string) {
  return requestClient.get<AgentApi.ModelReference[]>(
    `/agent/model/${id}/references`,
  );
}

/** 工具试运行（只允许只读工具） */
export function trialRunTool(id: string, input: Record<string, unknown>) {
  return requestClient.post<AgentToolTrialResult>(`/agent/tool/${id}/trial`, {
    input,
  });
}

/**
 * 按当前筛选条件导出全部运行记录 CSV（服务端导出，不是当前页）。
 *
 * @param params 与列表一致的筛选条件，分页参数忽略
 */
export function exportRunsCsv(
  params: Omit<AgentApi.RunListParams, 'page' | 'pageSize'>,
) {
  return requestClient.get<Blob>('/agent/run/export', {
    params,
    responseType: 'blob',
  });
}

/**
 * 重放一次运行：沿用原 run 的输入、Agent key 与版本新建会话并触发运行。
 *
 * @param id 原 run ID
 */
export function replayRun(id: string) {
  return requestClient.post<AgentRunReplayResult>(`/agent/run/${id}/replay`);
}

/**
 * 模型连通性测试：服务端解密密钥后请求供应商 /models。
 *
 * @param id 模型主键
 */
export function testModelConnection(id: string) {
  return requestClient.post<AgentModelTestResult>(`/agent/model/${id}/test`);
}

/**
 * 指标试算：按指标定义拼只读 SQL，最多返回 20 行。
 *
 * @param id 指标主键
 * @param input 日期与可选维度
 */
export function previewMetric(id: string, input: AgentMetricPreviewInput) {
  return requestClient.post<AgentMetricPreviewResult>(
    `/agent/metric/${id}/test`,
    input,
  );
}

/** Agent 变更记录列表（只读审计），按创建时间倒序 */
export function getAuditLogList(params: AgentApi.AuditLogListParams) {
  return requestClient.get<{ items: AgentApi.AuditLog[]; total: number }>(
    '/agent/audit/list',
    { params },
  );
}
