import type { AgentDefinition } from '@vben/contracts';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * Agent 定义：列表、创建、更新、发布、下线与版本删除。
 */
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
