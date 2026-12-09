import type {
  AgentArtifact,
  AgentDefinition,
  AgentMessage,
  AgentModel,
  AgentModelProvider,
  AgentRun,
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
export function getRunList(params: Recordable<any>) {
  return requestClient.get<{ items: AgentApi.Run[]; total: number }>(
    '/agent/run/list',
    { params },
  );
}

/** 链路树 */
export function getRunSpans(runId: string) {
  return requestClient.get<AgentApi.Span[]>(`/agent/run/${runId}/spans`);
}

/** artifact 全量数据 */
export function getArtifact(id: string) {
  return requestClient.get<AgentApi.ArtifactData>(`/agent/artifact/${id}`);
}
