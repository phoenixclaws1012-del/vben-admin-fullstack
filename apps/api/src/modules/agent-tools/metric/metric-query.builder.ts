import type { MetricGrain } from '@vben/contracts';

import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';
import type { ResolvedDataScope } from '../../data-scope/data-scope.service';

import {
  compileMetricExpression,
  compileMetricFilters,
} from './metric-expression';
import { policyFor, subjectColumnOf } from './metric-scope-policy';
import {
  buildScopeFragment,
  buildUserJoin,
  resolveDeptColumn,
  resolveDimensionColumn,
} from './metric-scope-sql';
import {
  assertSafeColumn,
  assertSafeExpression,
  assertSafeTable,
} from './metric-sql.guard';

/** 组 SQL 的入参 */
export interface MetricSqlInput {
  /** 指标目录条目 */
  metric: MetricDefinitionEntity;
  /** 起始日期，YYYY-MM-DD */
  from: string;
  /** 结束日期，YYYY-MM-DD */
  to: string;
  /** 维度，可空 */
  dimension?: string;
  /** 时间粒度；与 dimension 互斥 */
  grain?: MetricGrain;
  /** 用户时区 */
  timeZone: string;
  /** 数据范围 */
  scope: ResolvedDataScope;
  /** 行数上限 */
  limit: number;
}

/** 组好的 SQL 与参数 */
export interface MetricSql {
  /** SQL 文本 */
  sql: string;
  /** 参数 */
  params: unknown[];
}

/**
 * 组装指标查询 SQL。
 *
 * 时间按「用户时区下的自然日」过滤，最后统一包一层 LIMIT，
 * 保证即使聚合写错也不会把全表拉回来。数据范围由取数表的策略决定，
 * 指标配置里不再有可选项。
 *
 * @param input 查询条件
 */
export function buildMetricSql(input: MetricSqlInput): MetricSql {
  const { metric } = input;
  assertSafeTable(metric.sourceTable);
  const expression =
    metric.aggregation && metric.aggregation !== 'custom'
      ? compileMetricExpression(metric)
      : metric.expression;
  assertSafeExpression(expression);
  assertSafeColumn(metric.timeField);

  const policy = policyFor(metric.sourceTable);
  // 参数顺序：时间 3 个 → 指标过滤 → 数据范围；下面的 scope 起始序号同步后移
  const params: unknown[] = [input.from, input.to, input.timeZone];
  const filters = compileMetricFilters(metric.filters, params.length + 1);
  params.push(...filters.params);
  const scope = buildScopeFragment(policy, input.scope, params.length + 1);
  params.push(...scope.params);

  const join = buildUserJoin(policy);

  const timeFilter = `(t."${metric.timeField}" AT TIME ZONE $3)::date BETWEEN $1::date AND $2::date`;

  if (input.grain && input.dimension) {
    throw new Error('时间粒度与分组维度不能同时使用');
  }
  let dimensionSelect = '';
  let groupBy = '';
  let orderBy = 'ORDER BY value DESC';
  if (input.grain) {
    // 粒度来自固定枚举，直接内联；时间字段已通过 assertSafeColumn
    const bucket = `to_char(date_trunc('${input.grain}', (t."${metric.timeField}" AT TIME ZONE $3)), 'YYYY-MM-DD')`;
    dimensionSelect = `, ${bucket} AS bucket`;
    // 投影顺序：1=value、2=__subjects、3=bucket
    groupBy = 'GROUP BY 3';
    orderBy = 'ORDER BY bucket ASC';
  } else if (input.dimension) {
    const column = resolveDimensionColumn(policy, input.dimension);
    if (input.dimension === 'dept_id') {
      // 部门维度需要把 dept_id 翻译成可读部门名：用相关标量子查询取部门名，
      // 不整行 JOIN sys_dept（该表也有 status 列，JOIN 会与取数表的 status 歧义）。
      // 部门被删除 / 未分配时 COALESCE 成「未分配」，而不是透出 UUID 或空串。
      const deptColumn = resolveDeptColumn(policy);
      dimensionSelect = `, (SELECT COALESCE(d."name", '未分配') FROM "sys_dept" d WHERE d."id"::text = ${deptColumn}) AS dimension`;
    } else {
      dimensionSelect = `, ${column} AS dimension`;
    }
    // 投影顺序：1=value、2=__subjects、3=dimension；按维度位置分组，避免聚合列进 GROUP BY
    groupBy = 'GROUP BY 3';
  }

  const inner = `
    SELECT ${expression} AS value,
           COUNT(DISTINCT ${subjectColumnOf(policy)})::int AS __subjects${dimensionSelect}
    FROM "${metric.sourceTable}" t
    ${join}
    WHERE ${timeFilter}
      AND ${filters.sql}
      AND ${scope.sql}
    ${groupBy}
  `.trim();

  const limit = Math.max(1, Math.trunc(input.limit));
  return {
    params,
    sql: `SELECT * FROM (${inner}) AS q ${orderBy} LIMIT ${limit}`,
  };
}
