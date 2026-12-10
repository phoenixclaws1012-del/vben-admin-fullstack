import type {
  AgentArtifact,
  AgentDefinition,
  AgentMessage,
  AgentModel,
  AgentModelProvider,
  AgentRun,
  AgentRunListQuery,
  AgentRunSummary,
  AgentSession,
  AgentSpan,
  AgentStopResult,
  AgentToolItem,
  MetricDefinition,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace AgentApi {
  export type Definition = AgentDefinition;
  export type Tool = AgentToolItem;
  export type Metric = MetricDefinition;
  export type Model = AgentModel;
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
 * 后端返回 422，`details.agents` 是被引用的 Agent key 列表。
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
