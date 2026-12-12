import type { AgentToolReference, AgentToolTrialResult } from '@vben/contracts';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 工具：列表、启停与说明更新、引用查询、只读试运行。
 */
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

/** 工具被哪些 Agent 引用 */
export function getToolReferences(id: string) {
  return requestClient.get<{ items: AgentToolReference[] }>(
    `/agent/tool/${id}/references`,
  );
}

/** 工具试运行（只允许只读工具） */
export function trialRunTool(id: string, input: Record<string, unknown>) {
  return requestClient.post<AgentToolTrialResult>(`/agent/tool/${id}/trial`, {
    input,
  });
}
