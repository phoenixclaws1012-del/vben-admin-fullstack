import type {
  AgentEvalCase,
  AgentEvalCaseInput,
  AgentEvalReport,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

/**
 * 评测：用例增删改查与立即评测。
 */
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
