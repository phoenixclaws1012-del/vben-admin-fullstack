import type {
  MetricAggregation,
  MetricFilter,
  MetricFilterOp,
} from '@vben/contracts';

import { assertSafeColumn } from './metric-sql.guard';

/** 允许做结构化聚合的函数；custom 不参与编译 */
export const STRUCTURED_AGGREGATIONS = [
  'avg',
  'count',
  'count_distinct',
  'max',
  'min',
  'sum',
] as const;

/** 过滤操作符到 SQL 运算符的映射；in / null 判断单独处理 */
const OPERATOR_MAP: Record<
  Exclude<MetricFilterOp, 'in' | 'is_null' | 'not_null'>,
  string
> = {
  eq: '=',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  neq: '<>',
};

/**
 * 把结构化口径编译成聚合表达式。
 *
 * 列名一律加 `t.` 前缀并走列名校验；`count` 允许 `*`，
 * 其它聚合必须给出真实度量列。
 *
 * @param input 聚合方式与度量列
 */
export function compileMetricExpression(input: {
  aggregation: MetricAggregation;
  measure: null | string;
}): string {
  const { aggregation, measure } = input;
  if (aggregation === 'custom') {
    throw new Error('custom 口径不参与编译，请直接填写表达式');
  }
  if (!STRUCTURED_AGGREGATIONS.includes(aggregation)) {
    throw new Error(`不支持的聚合方式：${aggregation}`);
  }
  if (aggregation === 'count' && (!measure || measure === '*')) {
    return 'COUNT(*)';
  }
  const column = String(measure ?? '').trim();
  if (!column) {
    throw new Error('结构化口径缺少度量列');
  }
  assertSafeColumn(column);
  const quoted = `t."${column}"`;
  if (aggregation === 'count') return `COUNT(${quoted})`;
  if (aggregation === 'count_distinct') {
    return `COUNT(DISTINCT ${quoted})`;
  }
  return `${aggregation.toUpperCase()}(${quoted})`;
}

/**
 * 把结构化过滤条件编译成 WHERE 片段，值全部走参数占位。
 *
 * 参数编号从 `startIndex` 开始，与时间、数据范围参数共用同一个数组；
 * 没有条件时返回 `TRUE`，保证 WHERE 始终有明确条件。
 *
 * @param filters 过滤条件
 * @param startIndex 首个参数的占位序号（从 1 开始）
 */
export function compileMetricFilters(
  filters: MetricFilter[] | undefined,
  startIndex: number,
): { params: unknown[]; sql: string } {
  const params: unknown[] = [];
  const clauses: string[] = [];
  for (const filter of filters ?? []) {
    const column = String(filter?.column ?? '').trim();
    assertSafeColumn(column);
    const quoted = `t."${column}"`;
    const op = filter.op;

    if (op === 'is_null') {
      clauses.push(`${quoted} IS NULL`);
      continue;
    }
    if (op === 'not_null') {
      clauses.push(`${quoted} IS NOT NULL`);
      continue;
    }
    if (op === 'in') {
      const values = Array.isArray(filter.value) ? filter.value : [];
      if (values.length === 0) {
        throw new Error(`过滤条件 ${column} 的 in 取值不能为空`);
      }
      const placeholders = values.map((value) => {
        params.push(value);
        return `$${startIndex + params.length - 1}`;
      });
      clauses.push(`${quoted} IN (${placeholders.join(', ')})`);
      continue;
    }

    if (op === 'eq' && filter.value === null) {
      clauses.push(`${quoted} IS NULL`);
      continue;
    }
    if (op === 'neq' && filter.value === null) {
      clauses.push(`${quoted} IS NOT NULL`);
      continue;
    }
    const operator = OPERATOR_MAP[op];
    if (!operator) {
      throw new Error(`不支持的过滤操作：${String(op)}`);
    }
    params.push(filter.value);
    clauses.push(`${quoted} ${operator} $${startIndex + params.length - 1}`);
  }

  return {
    params,
    sql: clauses.length > 0 ? clauses.join(' AND ') : 'TRUE',
  };
}
