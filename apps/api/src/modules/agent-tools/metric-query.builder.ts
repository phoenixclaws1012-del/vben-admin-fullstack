import type { MetricDefinitionEntity } from '../agent-core/entities/metric-definition.entity';
import type { ResolvedDataScope } from '../data-scope/data-scope.service';

import { buildScopeFragment, resolveDimensionColumn } from './data-scope-sql';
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
 * 保证即使聚合写错也不会把全表拉回来。
 *
 * @param input 查询条件
 */
export function buildMetricSql(input: MetricSqlInput): MetricSql {
  const { metric } = input;
  assertSafeTable(metric.sourceTable);
  assertSafeExpression(metric.expression);
  assertSafeColumn(metric.timeField);

  const tag = metric.scopeTag;
  const params: unknown[] = [input.from, input.to, input.timeZone];
  const scope = buildScopeFragment(tag, input.scope, params.length + 1);
  params.push(...scope.params);

  // log 分支关联 sys_user 只取数据范围/维度用到的 id、username、dept_id；
  // 用子查询只投影这三列，避免 u 带出 sys_user.status 等与取数表 t 同名的列，
  // 导致表达式里未限定的 `status` 出现 42702 列名歧义。
  const join =
    tag === 'log'
      ? 'JOIN (SELECT "id", "username", "dept_id" FROM "sys_user") u ON u."username" = t."username"'
      : '';

  // 部门维度需要把 dept_id 翻译成可读部门名：用相关标量子查询取部门名，
  // 不整行 JOIN sys_dept（该表也有 status 列，JOIN 会与取数表的 status 歧义）。
  // 部门被删除/未分配时 COALESCE 成「未分配」，而不是透出 UUID 或空串。
  const dimensionIsDept = input.dimension === 'dept_id';
  const deptColumn = tag === 'log' ? 'u."dept_id"' : 't."dept_id"';

  const timeFilter = `(t."${metric.timeField}" AT TIME ZONE $3)::date BETWEEN $1::date AND $2::date`;

  let dimensionSelect = '';
  let groupBy = '';
  if (input.dimension) {
    if (dimensionIsDept) {
      dimensionSelect = `, (SELECT COALESCE(d."name", '未分配') FROM "sys_dept" d WHERE d."id"::text = ${deptColumn}) AS dimension`;
    } else {
      const column = resolveDimensionColumn(input.dimension, tag);
      dimensionSelect = `, ${column} AS dimension`;
    }
    groupBy = 'GROUP BY 2';
  }

  const inner = `
    SELECT ${metric.expression} AS value${dimensionSelect}
    FROM "${metric.sourceTable}" t
    ${join}
    WHERE ${timeFilter}
      AND ${scope.sql}
    ${groupBy}
  `.trim();

  const limit = Math.max(1, Math.trunc(input.limit));
  return {
    params,
    sql: `SELECT * FROM (${inner}) AS q ORDER BY value DESC LIMIT ${limit}`,
  };
}
