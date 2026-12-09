/**
 * 指标 SQL 白名单。
 *
 * 模型只能传指标 key、时间与维度；表名与聚合表达式来自指标目录，
 * 这里再做一层防御性校验：即使目录被写脏，也拼不出注入语句。
 */

/** 允许取数的表，只放业务只读视图/表 */
const ALLOWED_TABLES = new Set([
  'sys_log',
  'sys_login_log',
  'sys_transfer_task',
  'sys_user',
]);

/** 允许的函数名，覆盖计数与求和 */
const ALLOWED_FUNCTIONS = new Set([
  'AVG',
  'COALESCE',
  'COUNT',
  'FILTER',
  'MAX',
  'MIN',
  'ROUND',
  'SUM',
]);

/** 危险关键字，出现即拒绝 */
const FORBIDDEN_PATTERN =
  /;|--|\/\*|\b(ALTER|COPY|CREATE|DELETE|DROP|GRANT|INSERT|INTO|PG_|SELECT|TRUNCATE|UNION|UPDATE|INFORMATION_SCHEMA)\b/i;

/**
 * 校验聚合表达式。
 *
 * 允许 `COUNT(*)`、`SUM(amount)`、`COUNT(*) FILTER (WHERE status = 0)`
 * 这类写法；拒绝分号、注释、子查询与其他语句关键字。
 *
 * @param expression 目录里的表达式
 */
export function assertSafeExpression(expression: string): void {
  const text = String(expression ?? '').trim();
  if (!text) throw new Error('指标表达式为空');
  if (text.length > 300) throw new Error('指标表达式过长');
  if (FORBIDDEN_PATTERN.test(text)) throw new Error('指标表达式包含禁用片段');
  for (const fn of text.matchAll(/([A-Z_][A-Z0-9_]*)\s*\(/gi)) {
    const name = (fn[1] ?? '').toUpperCase();
    if (!ALLOWED_FUNCTIONS.has(name)) {
      throw new Error(`指标表达式使用了未允许的函数：${name}`);
    }
  }
}

/**
 * 校验取数表。
 *
 * @param table 目录里的表名
 */
export function assertSafeTable(table: string): void {
  if (!ALLOWED_TABLES.has(String(table))) {
    throw new Error(`指标取数表不在白名单：${table}`);
  }
}

/**
 * 校验维度列名，只允许小写字母、数字与下划线。
 *
 * @param column 列名
 */
export function assertSafeColumn(column: string): void {
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(String(column))) {
    throw new Error(`非法的列名：${column}`);
  }
}
