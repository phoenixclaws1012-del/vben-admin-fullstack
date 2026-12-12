import type { AgentModelTestResult } from '@vben/contracts';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 模型与供应商：列表、增删改、引用查询、连通性测试。
 */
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

/** 模型被哪些 Agent 版本引用（主模型或兜底模型，逐版本明细） */
export function getModelReferences(id: string) {
  return requestClient.get<AgentApi.ModelReference[]>(
    `/agent/model/${id}/references`,
  );
}

/**
 * 模型连通性测试：服务端解密密钥后请求供应商 /models。
 *
 * @param id 模型主键
 */
export function testModelConnection(id: string) {
  return requestClient.post<AgentModelTestResult>(`/agent/model/${id}/test`);
}
