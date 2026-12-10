import type { ResolvedDataScope } from '../data-scope/data-scope.service';

/** 数据范围片段 */
export interface ScopeFragment {
  /** 追加到 WHERE 的条件 */
  sql: string;
  /** 参数，按出现顺序 */
  params: unknown[];
}

/**
 * 按指标声明的 scope_tag 生成 SQL 层的数据范围条件。
 *
 * - `user`：直接过滤业务表的 `dept_id` / `id`；
 * - `log`：日志表按 `username` 关联 `sys_user` 后再过滤部门；
 * - `none`：全局配置类数据，不加条件。
 *
 * 条件是拼在 SQL 里的，模型既看不到也删不掉。
 *
 * @param tag 指标声明的范围类型
 * @param scope 已解析的数据范围
 * @param startIndex 起始占位符序号，从 1 开始
 */
export function buildScopeFragment(
  tag: 'log' | 'none' | 'user',
  scope: ResolvedDataScope,
  startIndex: number,
): ScopeFragment {
  if (tag === 'none' || scope.all) return { params: [], sql: 'TRUE' };
  if (tag === 'user') {
    if (scope.selfOnly) {
      return { params: [scope.userId], sql: `t."id" = $${startIndex}::uuid` };
    }
    if (scope.deptIds.length === 0) return { params: [], sql: 'FALSE' };
    return {
      params: [scope.deptIds],
      sql: `t."dept_id" = ANY($${startIndex}::text[])`,
    };
  }
  if (scope.selfOnly) {
    return { params: [scope.userId], sql: `u."id" = $${startIndex}::uuid` };
  }
  if (scope.deptIds.length === 0) return { params: [], sql: 'FALSE' };
  return {
    params: [scope.deptIds],
    sql: `u."dept_id" = ANY($${startIndex}::text[])`,
  };
}

/**
 * 维度列的解析：日志表在关联后的用户表上取部门。
 *
 * @param dimension 逻辑维度名
 * @param tag 指标范围类型
 */
export function resolveDimensionColumn(
  dimension: string,
  tag: 'log' | 'none' | 'user',
): string {
  if (tag === 'log') {
    if (dimension === 'dept_id') return 'u."dept_id"';
    if (dimension === 'username') return 't."username"';
  }
  if (dimension === 'dept_id') return 't."dept_id"';
  if (dimension === 'username') return 't."username"';
  throw new Error(`未知维度：${dimension}，当前仅支持 dept_id / username`);
}
