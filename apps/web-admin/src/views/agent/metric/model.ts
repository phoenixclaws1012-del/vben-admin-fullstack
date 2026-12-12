import type { AgentApi } from '#/api/agent';

/**
 * 指标目录的纯逻辑：筛选、提交体、表单回填、422 明细解析。
 */

/** 指标表单值 */
export interface MetricFormValues {
  dimensions?: string;
  expression: string;
  key: string;
  name: string;
  scopeTag: AgentApi.Metric['scopeTag'];
  sourceTable: string;
  synonyms?: string;
  timeField: string;
  unit: string;
}

/** 列表筛选条件（接口返回全量数组，筛选在页面内完成） */
export interface MetricFilterValues {
  keyword?: string;
  status?: 0 | 1 | '';
}

/** 后端 422 返回的逐项校验问题 */
export interface ValidationIssue {
  field: string;
  message: string;
}

/**
 * 关键词与状态筛选：Key、名称都参与匹配。
 *
 * @param list 指标列表
 * @param values 筛选条件
 */
export function filterMetrics(
  list: AgentApi.Metric[],
  values: MetricFilterValues,
): AgentApi.Metric[] {
  const keyword = (values.keyword ?? '').trim().toLowerCase();
  return list.filter((item) => {
    if (
      keyword &&
      !(
        item.key.toLowerCase().includes(keyword) ||
        item.name.toLowerCase().includes(keyword)
      )
    ) {
      return false;
    }
    if (
      values.status !== undefined &&
      values.status !== '' &&
      item.status !== values.status
    ) {
      return false;
    }
    return true;
  });
}

/**
 * 逗号分隔文本转数组：逐项 trim，丢弃空项。
 *
 * @param text 原始文本
 */
export function splitList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * 构造新增 / 更新的提交体。
 *
 * @param values 表单值
 */
export function buildMetricPayload(
  values: MetricFormValues,
): Partial<AgentApi.Metric> {
  return {
    dimensions: splitList(values.dimensions ?? ''),
    expression: values.expression.trim(),
    key: values.key.trim(),
    name: values.name.trim(),
    scopeTag: values.scopeTag,
    sourceTable: values.sourceTable.trim(),
    synonyms: splitList(values.synonyms ?? ''),
    timeField: values.timeField.trim(),
    unit: values.unit.trim(),
  };
}

/**
 * 编辑时将指标回填为表单值。
 *
 * @param metric 指标
 */
export function buildMetricFormValues(
  metric: AgentApi.Metric,
): MetricFormValues {
  return {
    dimensions: metric.dimensions.join(','),
    expression: metric.expression,
    key: metric.key,
    name: metric.name,
    scopeTag: metric.scopeTag,
    sourceTable: metric.sourceTable,
    synonyms: metric.synonyms.join(','),
    timeField: metric.timeField,
    unit: metric.unit,
  };
}

/**
 * 新增时的默认值。
 */
export function buildCreateMetricValues(): MetricFormValues {
  return {
    dimensions: '',
    expression: 'COUNT(*)',
    key: '',
    name: '',
    scopeTag: 'user',
    sourceTable: 'sys_user',
    synonyms: '',
    timeField: 'create_time',
    unit: '人',
  };
}

/**
 * 从 422 响应里取 `details.issues`，非该结构时返回空数组。
 *
 * @param error 任意异常
 */
export function readIssues(error: unknown): ValidationIssue[] {
  const data = (
    error as {
      response?: { data?: { details?: { issues?: unknown } } };
    }
  )?.response?.data;
  const issues = data?.details?.issues;
  if (!Array.isArray(issues)) return [];
  return issues.filter(
    (item): item is ValidationIssue =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as { field?: unknown }).field === 'string' &&
      typeof (item as { message?: unknown }).message === 'string',
  );
}

/**
 * 删除确认正文，避免模板换行把中文文案拆出空格。
 *
 * @param row 待删除指标
 */
export function buildDeleteSummary(row: AgentApi.Metric | null): string {
  if (!row) return '';
  return `删除指标「${row.name}」（key：${row.key}）后，历史消息里的图表仍可查看，但新问题不再命中该指标。`;
}
