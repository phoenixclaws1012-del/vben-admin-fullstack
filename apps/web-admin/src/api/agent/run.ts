import type { AgentRunReplayResult } from '@vben/contracts';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 运行记录：列表、汇总、链路树、导出、重放，以及 artifact 数据。
 */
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
