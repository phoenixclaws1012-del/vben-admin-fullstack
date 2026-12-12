import type {
  AgentMetricPreviewInput,
  AgentMetricPreviewResult,
} from '@vben/contracts';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 指标：增删改查与只读试算。
 */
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
