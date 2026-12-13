import type { ResolvedDataScope } from '../../data-scope/data-scope.service';
import type { TableScopePolicy } from './metric-scope-policy';

/** 数据范围片段 */
export interface ScopeFragment {
  /** 追加到 WHERE 的条件 */
  sql: string;
  /** 参数，按出现顺序 */
  params: unknown[];
}

/**
 * 按表策略生成 SQL 层的数据范围条件。
 *
 * 条件是拼在 SQL 里的，模型既看不到也删不掉；`none` 这种「不注入」的口子
 * 不再存在——没登记策略的表在 `policyFor` 就会被拒绝。
 *
 * @param policy 取数表策略
 * @param scope 已解析的数据范围
 * @param startIndex 起始占位符序号，从 1 开始
 */
export function buildScopeFragment(
  policy: TableScopePolicy,
  scope: ResolvedDataScope,
  startIndex: number,
): ScopeFragment {
  if (scope.all) return { params: [], sql: 'TRUE' };
  if (policy.kind === 'owned') {
    return scopedFragment(
      policy.idColumn,
      policy.deptColumn,
      scope,
      startIndex,
    );
  }
  // 日志 / 任务表没有 dept_id，部门与本人范围都落在关联出来的用户行上
  return scopedFragment('u."id"', 'u."dept_id"', scope, startIndex);
}

/**
 * 关联用户表的片段；表自带归属列时不需要关联。
 *
 * 用 LEFT JOIN 而不是 INNER JOIN：主体已删除的历史记录仍应计入全局口径，
 * 只有按部门 / 本人过滤时才被自然排除，避免总数因为删用户而变小。
 *
 * @param policy 取数表策略
 */
export function buildUserJoin(policy: TableScopePolicy): string {
  if (policy.kind === 'owned') return '';
  const on =
    policy.subjectType === 'uuid'
      ? `u."id" = ${policy.subjectColumn}`
      : `u."id"::text = ${policy.subjectColumn}`;
  // 子查询只投影 id、dept_id：避免带出 sys_user.status 等与取数表同名的列，
  // 导致表达式里未限定的 `status` 出现 42702 列名歧义。
  return `LEFT JOIN (SELECT "id", "dept_id" FROM "sys_user") u ON ${on}`;
}

/**
 * 维度列的解析：逻辑维度名 → 投影表达式。
 *
 * @param policy 取数表策略
 * @param dimension 逻辑维度名
 */
export function resolveDimensionColumn(
  policy: TableScopePolicy,
  dimension: string,
): string {
  const column = policy.dimensions[dimension];
  if (!column) {
    const supported = Object.keys(policy.dimensions).join(' / ');
    throw new Error(
      `未知维度：${dimension}，${policy.table} 当前仅支持 ${supported}`,
    );
  }
  return column;
}

/**
 * 部门列：`dept_id` 维度翻译成部门名时使用。
 *
 * @param policy 取数表策略
 */
export function resolveDeptColumn(policy: TableScopePolicy): string {
  return policy.kind === 'owned' ? policy.deptColumn : 'u."dept_id"';
}

/** 本人 / 部门两种范围共用同一段拼装逻辑 */
function scopedFragment(
  identityColumn: string,
  deptColumn: string,
  scope: ResolvedDataScope,
  startIndex: number,
): ScopeFragment {
  if (scope.selfOnly) {
    return {
      params: [scope.userId],
      sql: `${identityColumn} = $${startIndex}::uuid`,
    };
  }
  if (scope.deptIds.length === 0) return { params: [], sql: 'FALSE' };
  return {
    params: [scope.deptIds],
    sql: `${deptColumn} = ANY($${startIndex}::text[])`,
  };
}
