/**
 * 取数表的数据范围策略。
 *
 * 策略跟「表」走，不跟指标配置走：运营可以新增 / 停用指标，但改不了某张表
 * 的可见范围。表没登记策略就直接拒绝取数，新增取数表必须走代码评审，
 * 不提供「不注入范围」这种可在后台勾选的选项。
 */

/** 单张取数表的数据范围策略 */
export type TableScopePolicy =
  | {
      /** 可用维度：逻辑维度名 → 投影表达式 */
      dimensions: Record<string, string>;
      /** 需要关联 sys_user 才能判定归属 */
      kind: 'joined';
      /** 最小统计单元：不同主体数低于该值时隐藏，0 表示不做披露控制 */
      minCellSize: number;
      /** 本表主体列，已带表别名 */
      subjectColumn: string;
      /** 与 sys_user.id 比较时的类型：uuid 直接比，text 需转换 */
      subjectType: 'text' | 'uuid';
      /** 取数表 */
      table: string;
    }
  | {
      /** 部门列，已带表别名 */
      deptColumn: string;
      /** 可用维度：逻辑维度名 → 投影表达式 */
      dimensions: Record<string, string>;
      /** 主体列，已带表别名 */
      idColumn: string;
      /** 表自带归属列，直接过滤 */
      kind: 'owned';
      /** 最小统计单元：不同主体数低于该值时隐藏，0 表示不做披露控制 */
      minCellSize: number;
      /** 取数表 */
      table: string;
    };

/**
 * 已登记的取数表策略。
 *
 * 关联一律用不可变主键（user_id / operator_id），不用 username：
 * 用户名可以修改、可以被复用，按它关联会把历史记录从一个人挪到另一个人。
 * `username` 维度取事件发生时落库的值，属于事件事实，不做实时翻译。
 *
 * `minCellSize` 是披露控制阈值：分组内不同主体数少于该值时隐藏该分组，
 * 并做互补抑制，避免用总量相减反推出被隐藏的值。内部工具默认按人级数据取 5。
 */
const PERSON_LEVEL_MIN_CELL = 5;

const POLICIES: Record<string, TableScopePolicy> = {
  sys_login_log: {
    dimensions: { dept_id: 'u."dept_id"', username: 't."username"' },
    kind: 'joined',
    minCellSize: PERSON_LEVEL_MIN_CELL,
    subjectColumn: 't."user_id"',
    subjectType: 'uuid',
    table: 'sys_login_log',
  },
  sys_log: {
    dimensions: { dept_id: 'u."dept_id"', username: 't."username"' },
    kind: 'joined',
    minCellSize: PERSON_LEVEL_MIN_CELL,
    subjectColumn: 't."user_id"',
    subjectType: 'uuid',
    table: 'sys_log',
  },
  sys_transfer_task: {
    // operator_id 是 varchar(64)，与 sys_user.id(uuid) 比较需要显式转换
    dimensions: { dept_id: 'u."dept_id"', username: 't."operator_name"' },
    kind: 'joined',
    minCellSize: PERSON_LEVEL_MIN_CELL,
    subjectColumn: 't."operator_id"',
    subjectType: 'text',
    table: 'sys_transfer_task',
  },
  sys_user: {
    deptColumn: 't."dept_id"',
    dimensions: { dept_id: 't."dept_id"', username: 't."username"' },
    idColumn: 't."id"',
    kind: 'owned',
    minCellSize: PERSON_LEVEL_MIN_CELL,
    table: 'sys_user',
  },
};

/**
 * 取某张表的数据范围策略；未登记的表直接拒绝，不允许兜底成「不过滤」。
 *
 * @param table 取数表名
 */
export function policyFor(table: string): TableScopePolicy {
  const policy = POLICIES[table];
  if (!policy) {
    throw new Error(`取数表 ${table} 未登记数据范围策略，禁止取数`);
  }
  return policy;
}

/** 已登记策略的表名，供文档与校验提示使用 */
export function policyTables(): string[] {
  return Object.keys(POLICIES);
}

/**
 * 披露控制使用的统计主体列：去重后是「涉及多少人」，不是「多少行」。
 *
 * @param policy 取数表策略
 */
export function subjectColumnOf(policy: TableScopePolicy): string {
  return policy.kind === 'owned' ? policy.idColumn : policy.subjectColumn;
}
