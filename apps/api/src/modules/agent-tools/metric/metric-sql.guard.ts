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

/** 允许的函数名，覆盖计数与求和；只做聚合，不开放日期/字符串加工函数 */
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

/** 敏感字段：不开放给指标取数，也不在表元数据里展示 */
const SENSITIVE_COLUMN_PATTERN =
  /(password|passwd|pwd|salt|secret|token|phone|mobile|email|id_card|bank_card)/i;

/** 危险关键字，出现即拒绝（不放宽匹配范围） */
const FORBIDDEN_PATTERN =
  /;|--|\/\*|\b(ALTER|COPY|CREATE|DELETE|DROP|GRANT|INSERT|INTO|PG_|SELECT|TRUNCATE|UNION|UPDATE|INFORMATION_SCHEMA)\b/i;

/** 聚合函数白名单提示，附在拒绝文案里给出可执行改写方向 */
const FUNCTION_SUGGESTION = '可改为 COUNT / SUM / AVG / MAX / MIN 等聚合函数';

/**
 * 判断字段是否属于敏感字段。
 *
 * @param column 字段名
 */
export function isSensitiveColumn(column: string): boolean {
  return SENSITIVE_COLUMN_PATTERN.test(String(column ?? ''));
}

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
  if (!text) {
    throw new Error('指标表达式为空，请填写一条聚合表达式，例如 COUNT(*)');
  }
  if (text.length > 300)
    throw new Error('指标表达式过长，请控制在 300 字符以内');
  if (SENSITIVE_COLUMN_PATTERN.test(text)) {
    throw new Error(
      '表达式包含敏感字段（密码 / 手机号 / 邮箱 / Token 等），不开放指标取数',
    );
  }
  if (FORBIDDEN_PATTERN.test(text)) {
    if (/;/.test(text)) {
      throw new Error('表达式不允许分号，请删掉多余语句，只保留一条聚合表达式');
    }
    if (/--|\/\*/.test(text)) {
      throw new Error('表达式不允许注释，请删除注释片段后再保存');
    }
    throw new Error(
      '表达式包含禁用 SQL 关键字（如 SELECT / UNION / INSERT 等），只允许聚合写法',
    );
  }
  for (const fn of text.matchAll(/([A-Z_][A-Z0-9_]*)\s*\(/gi)) {
    const name = (fn[1] ?? '').toUpperCase();
    if (!ALLOWED_FUNCTIONS.has(name)) {
      throw new Error(`函数 ${name} 不在表达式白名单，${FUNCTION_SUGGESTION}`);
    }
  }

  // 浅语法健全性：括号配平 / 首尾悬空 / 空参数 / 连续运算符；不做完整 SQL 解析
  assertBalancedParentheses(text);
  assertNoDanglingEdge(text);
  assertNoEmptyParens(text);
  assertNoConsecutiveOperators(text);
}

/** 括号左右配平，嵌套顺序不得为负 */
function assertBalancedParentheses(text: string): void {
  let depth = 0;
  for (const char of text) {
    if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
      if (depth < 0) throw new Error('表达式括号不完整，请补齐后重试');
    }
  }
  if (depth !== 0) throw new Error('表达式括号不完整，请补齐后重试');
}

/** 首尾不得是悬空的运算符 / 逗号 / 开括号 */
function assertNoDanglingEdge(text: string): void {
  const edgeChars = new Set(['%', '(', '*', '+', ',', '-', '/']);
  const first = text[0];
  const last = text[text.length - 1];
  if (edgeChars.has(first) || edgeChars.has(last)) {
    throw new Error('表达式首尾不完整，请检查是否有悬空的运算符、逗号或括号');
  }
}

/** 括号内不允许空参数（COUNT(*) 的 * 视为合法参数） */
function assertNoEmptyParens(text: string): void {
  if (/\(\s*\)/.test(text)) {
    throw new Error('函数括号内缺少参数，例如 COUNT(*) 或 SUM(amount)');
  }
}

/** 连续二元运算符拒绝；一元 +/- 仅允许出现在开头、开括号或逗号之后 */
function assertNoConsecutiveOperators(text: string): void {
  const tokens =
    text.match(
      /[A-Za-z_][A-Za-z0-9_]*|\d+|\*|<>|<=|>=|!=|=|\+|-|\*|\/|%|\|\||[,()]/g,
    ) ?? [];
  const operatorRe = /^(<>|<=|>=|!=|=|\+|-|\*|\/|%|\|\|)$/;
  let prev: 'op' | 'open' | 'operand' | null = null;
  for (const token of tokens) {
    if (operatorRe.test(token)) {
      if (prev === 'op') throw new Error('表达式存在连续运算符，请检查写法');
      prev = 'op';
    } else if (token === '(' || token === ',') {
      prev = 'open';
    } else {
      prev = 'operand';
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
    throw new Error(
      `指标取数表不在白名单：${table}，允许 sys_log / sys_login_log / sys_transfer_task / sys_user`,
    );
  }
}

/**
 * 校验可分析字段：先过列名规则，再拒绝敏感字段。
 *
 * @param column 列名
 */
export function assertAnalyzableColumn(column: string): void {
  assertSafeColumn(column);
  if (isSensitiveColumn(column)) {
    throw new Error(`字段 ${column} 属于敏感字段，不开放指标取数`);
  }
}

/**
 * 校验维度列名，只允许小写字母、数字与下划线。
 *
 * @param column 列名
 */
export function assertSafeColumn(column: string): void {
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(String(column))) {
    throw new Error('非法的列名：只允许小写字母、数字与下划线');
  }
}
