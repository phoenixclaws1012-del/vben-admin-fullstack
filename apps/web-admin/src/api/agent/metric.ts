import type {
  AgentMetricPreviewInput,
  AgentMetricPreviewResult,
} from '@vben/contracts';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 指标：增删改查、只读试算、表元数据与评测生成。
 */
/** 指标列表 */
export function getMetricList() {
  return requestClient.get<AgentApi.Metric[]>('/agent/metric/list');
}

/** 已登记取数表及字段 */
export function getMetricTables() {
  return requestClient.get<AgentApi.MetricTable[]>('/agent/metric/tables');
}

/** 指标近 7 天取数次数 */
export function getMetricUsage() {
  return requestClient.get<AgentApi.MetricUsage>('/agent/metric/usage');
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

/** 按指标生成总量、分组、趋势三条评测用例 */
export function generateMetricEvalCases(id: string, agentKey: string) {
  return requestClient.post<AgentApi.MetricEvalCaseGenerateResult>(
    `/agent/metric/${id}/eval-cases`,
    { agentKey },
  );
}

/** 指标版本历史 */
export function getMetricRevisions(id: string) {
  return requestClient.get<AgentApi.MetricRevision[]>(
    `/agent/metric/${id}/revisions`,
  );
}

/** 回滚指标到指定版本 */
export function rollbackMetric(
  id: string,
  version: number,
  changeNote?: string,
) {
  return requestClient.post<AgentApi.Metric>(`/agent/metric/${id}/rollback`, {
    changeNote,
    version,
  });
}

/** 导出全部指标 YAML */
export function exportMetricYaml() {
  return requestClient.get<AgentApi.MetricYamlExport>(
    '/agent/metric/export/yaml',
  );
}

/** 先校验或直接导入指标 YAML */
export function importMetricYaml(
  content: string,
  options: { dryRun?: boolean; overwrite?: boolean } = {},
) {
  return requestClient.post<AgentApi.MetricImportResult>(
    '/agent/metric/import',
    {
      content,
      dryRun: options.dryRun ?? true,
      overwrite: options.overwrite ?? false,
    },
  );
}

/** 指标调用看板 */
export function getMetricUsageDashboard(days = 7) {
  return requestClient.get<AgentApi.MetricUsageDashboard>(
    '/agent/metric/usage/dashboard',
    { params: { days } },
  );
}
