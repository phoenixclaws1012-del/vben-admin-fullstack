import type { AgentApi } from '#/api/agent';

/**
 * 指标目录的纯逻辑：筛选、提交体、表单回填、422 明细解析。
 */

/** 指标表单值 */
export interface MetricFormValues {
  aggregation: AgentApi.Metric['aggregation'];
  dimensions?: string;
  expression: string;
  filters: string;
  key: string;
  measure?: string;
  name: string;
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
 * 指标口径的可读摘要。
 *
 * 结构化口径按聚合方式、度量列与过滤条件重新拼一段人话 SQL 风格文本，
 * 避免列表只显示聚合函数、看不到过滤条件；custom 直接显示原表达式。
 *
 * @param metric 指标
 */
export function metricLabel(metric: AgentApi.Metric): string {
  if (!metric.aggregation || metric.aggregation === 'custom') {
    return metric.expression;
  }
  const measure = metric.measure?.trim();
  let base: string;
  if (metric.aggregation === 'count' && (!measure || measure === '*')) {
    base = 'COUNT(*)';
  } else if (metric.aggregation === 'count_distinct') {
    base = `COUNT(DISTINCT ${measure ?? ''})`;
  } else {
    base = `${metric.aggregation.toUpperCase()}(${measure ?? ''})`;
  }
  const filters = (metric.filters ?? []).map((filter) => formatFilter(filter));
  return filters.length > 0 ? `${base} WHERE ${filters.join(' AND ')}` : base;
}

/**
 * 业务口径摘要：列表和详情默认展示这层，不直接暴露 SQL。
 *
 * @param metric 指标
 */
export function metricBusinessLabel(metric: AgentApi.Metric): string {
  const aggregation = metric.aggregation ?? 'custom';
  if (aggregation === 'custom') {
    return '自定义表达式（技术映射里查看）';
  }
  const measure = metric.measure?.trim();
  const labels: Record<string, string> = {
    avg: '平均值',
    count: measure && measure !== '*' ? `记录数（${measure}）` : '记录数',
    count_distinct: `去重计数（${measure ?? '—'}）`,
    max: `最大值（${measure ?? '—'}）`,
    min: `最小值（${measure ?? '—'}）`,
    sum: `求和（${measure ?? '—'}）`,
  };
  const base = labels[aggregation] ?? aggregation;
  const filters = (metric.filters ?? []).map((filter) => formatFilter(filter));
  return filters.length > 0 ? `${base}；过滤条件：${filters.join('，')}` : base;
}

/** 单条过滤条件转可读文本 */
function formatFilter(filter: AgentApi.Metric['filters'][number]): string {
  if (filter.op === 'is_null') return `${filter.column} IS NULL`;
  if (filter.op === 'not_null') return `${filter.column} IS NOT NULL`;
  if (filter.op === 'in') {
    const values = Array.isArray(filter.value) ? filter.value : [];
    return `${filter.column} IN (${values.map((item) => JSON.stringify(item)).join(', ')})`;
  }
  const operator: Record<string, string> = {
    eq: '=',
    gt: '>',
    gte: '>=',
    lt: '<',
    lte: '<=',
    neq: '<>',
  };
  return `${filter.column} ${operator[filter.op] ?? filter.op} ${JSON.stringify(filter.value)}`;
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
 * 解析过滤条件 JSON；结构化口径才允许过滤。
 *
 * 只做前端形状校验，操作符与列是否存在由后端 422 返回逐项问题。
 *
 * @param text 文本域内容
 * @param aggregation 聚合方式
 */
export function parseMetricFilters(
  text: string,
  aggregation: AgentApi.Metric['aggregation'],
): AgentApi.Metric['filters'] {
  if (aggregation === 'custom') return [];
  const raw = text.trim();
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('过滤条件必须是合法的 JSON 数组');
  }
  if (!Array.isArray(parsed)) {
    throw new TypeError('过滤条件必须是 JSON 数组');
  }
  return parsed.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`第 ${index + 1} 条过滤条件格式不正确`);
    }
    const record = item as { column?: unknown; op?: unknown };
    if (typeof record.column !== 'string' || !record.column.trim()) {
      throw new Error(`第 ${index + 1} 条过滤条件缺少列名`);
    }
    if (typeof record.op !== 'string' || !record.op.trim()) {
      throw new Error(`第 ${index + 1} 条过滤条件缺少操作符`);
    }
    return record as AgentApi.Metric['filters'][number];
  });
}

/**
 * 构造新增 / 更新的提交体。
 *
 * 结构化口径只传聚合方式、度量列与过滤条件，表达式由服务端编译；
 * custom 才直接提交人工表达式。过滤条件 JSON 不合法时抛出带人话的错误。
 *
 * @param values 表单值
 */
export function buildMetricPayload(
  values: MetricFormValues,
): Partial<AgentApi.Metric> {
  const aggregation = values.aggregation;
  const measure = (values.measure ?? '').trim();
  if (
    aggregation !== 'custom' &&
    aggregation !== 'count' &&
    measure.length === 0
  ) {
    throw new Error('该聚合方式必须填写度量列');
  }
  return {
    aggregation,
    dimensions: splitList(values.dimensions ?? ''),
    expression: aggregation === 'custom' ? values.expression.trim() : '',
    filters: parseMetricFilters(values.filters, aggregation),
    key: values.key.trim(),
    measure: aggregation === 'custom' || measure.length === 0 ? null : measure,
    name: values.name.trim(),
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
    aggregation: metric.aggregation ?? 'custom',
    dimensions: metric.dimensions.join(','),
    expression: metric.expression,
    filters: JSON.stringify(metric.filters ?? [], null, 2),
    key: metric.key,
    measure: metric.measure ?? '',
    name: metric.name,
    sourceTable: metric.sourceTable,
    synonyms: metric.synonyms.join(','),
    timeField: metric.timeField,
    unit: metric.unit,
  };
}

/**
 * 新增时的默认值：默认走结构化计数，不再要求运营手写 SQL。
 */
export function buildCreateMetricValues(): MetricFormValues {
  return {
    aggregation: 'count',
    dimensions: '',
    expression: 'COUNT(*)',
    filters: '[]',
    key: '',
    measure: '*',
    name: '',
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
