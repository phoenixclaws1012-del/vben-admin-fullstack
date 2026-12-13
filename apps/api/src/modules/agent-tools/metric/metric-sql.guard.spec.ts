import {
  assertAnalyzableColumn,
  assertSafeColumn,
  assertSafeExpression,
  assertSafeTable,
} from './metric-sql.guard';

/**
 * 本地开发库 sys_metric_definition 的真实记录（核对自 127.0.0.1:55432 / vben_admin），
 * 作为白名单零拦截的 fixture：保存期校验必须对这 5 条原样通过。
 */
const REAL_METRICS = [
  {
    expression: 'COUNT(*) FILTER (WHERE status = 0)',
    key: 'failed_logins',
    sourceTable: 'sys_login_log',
    timeField: 'login_time',
  },
  {
    expression: 'COUNT(*)',
    key: 'logins',
    sourceTable: 'sys_login_log',
    timeField: 'login_time',
  },
  {
    expression: 'COUNT(*)',
    key: 'new_users',
    sourceTable: 'sys_user',
    timeField: 'create_time',
  },
  {
    expression: 'COUNT(*)',
    key: 'operations',
    sourceTable: 'sys_log',
    timeField: 'create_time',
  },
  {
    expression: 'COUNT(*)',
    key: 'total_users',
    sourceTable: 'sys_user',
    timeField: 'create_time',
  },
] as const;

describe('指标 SQL 白名单：本地真实指标零拦截', () => {
  it.each(REAL_METRICS)(
    '$key 表达式 / 表 / 时间字段全部通过白名单',
    (metric) => {
      expect(() => assertSafeExpression(metric.expression)).not.toThrow();
      expect(() => assertSafeTable(metric.sourceTable)).not.toThrow();
      expect(() => assertSafeColumn(metric.timeField)).not.toThrow();
    },
  );

  it('5 条真实表达式全部是 COUNT 聚合，未使用白名单外函数', () => {
    const expressions = REAL_METRICS.map((metric) => metric.expression);
    expect(expressions).toHaveLength(5);
    for (const expression of expressions) {
      for (const fn of expression.matchAll(/([A-Z_][A-Z0-9_]*)\s*\(/gi)) {
        expect([
          'AVG',
          'COALESCE',
          'COUNT',
          'FILTER',
          'MAX',
          'MIN',
          'ROUND',
          'SUM',
        ]).toContain((fn[1] ?? '').toUpperCase());
      }
    }
  });
});

describe('指标 SQL 白名单：拒绝场景给出可执行改写建议', () => {
  it('空表达式提示填写聚合表达式', () => {
    expect(() => assertSafeExpression('')).toThrow(/COUNT\(\*\)/);
    expect(() => assertSafeExpression('   ')).toThrow(/不能为空|COUNT/);
  });

  it('分号提示删除多余语句', () => {
    expect(() =>
      assertSafeExpression('COUNT(*); DELETE FROM sys_user'),
    ).toThrow(/分号.*删掉多余语句/);
  });

  it('注释片段提示删除注释', () => {
    expect(() => assertSafeExpression('COUNT(*) -- 备注')).toThrow(/注释/);
    expect(() => assertSafeExpression('COUNT(*) /* x */')).toThrow(/注释/);
  });

  it('禁用关键字提示只允许聚合写法', () => {
    expect(() => assertSafeExpression('SELECT * FROM sys_user')).toThrow(
      /禁用 SQL 关键字/,
    );
    expect(() => assertSafeExpression('COUNT(*) UNION SELECT 1')).toThrow(
      /禁用 SQL 关键字/,
    );
  });

  it('白名单外函数点名函数并给出聚合改写方向', () => {
    expect(() => assertSafeExpression('LEN(username)')).toThrow(/LEN/);
    expect(() => assertSafeExpression('LEN(username)')).toThrow(
      /COUNT \/ SUM \/ AVG/,
    );
  });

  it('非白名单表给出允许的表清单', () => {
    expect(() => assertSafeTable('sys_agent_run')).toThrow(
      /sys_log|sys_login_log|sys_user/,
    );
  });

  it('非法列名提示命名规则', () => {
    expect(() => assertSafeColumn('Dept-Id')).toThrow(/小写字母、数字与下划线/);
  });
});

describe('浅语法健全性：残缺表达式直接 422', () => {
  it.each(['SUM(', 'COUNT(*'])('括号不配平：$expression 拒绝', (expression) => {
    expect(() => assertSafeExpression(expression)).toThrow(/括号不完整/);
  });

  it('首尾悬空运算符 / 逗号 / 开括号拒绝', () => {
    expect(() => assertSafeExpression('SUM(x) +')).toThrow(/首尾不完整/);
    expect(() => assertSafeExpression(', SUM(x)')).toThrow(/首尾不完整/);
  });

  it('空括号参数拒绝（COUNT(*) 合法）', () => {
    expect(() => assertSafeExpression('SUM()')).toThrow(/括号内缺少参数/);
    expect(() => assertSafeExpression('COUNT()')).toThrow(/括号内缺少参数/);
    expect(() => assertSafeExpression('COUNT(*)')).not.toThrow();
  });

  it('连续运算符拒绝', () => {
    expect(() => assertSafeExpression('amount + * 2')).toThrow(/连续运算符/);
    expect(() => assertSafeExpression('a || || b')).toThrow(/连续运算符/);
  });

  it.each([
    'COUNT(*)',
    'COUNT(*) FILTER (WHERE status = 0)',
    'COALESCE(SUM(amount), 0)',
  ])('合法复合表达式通过：$expression', (expression) => {
    expect(() => assertSafeExpression(expression)).not.toThrow();
  });
});

describe('敏感字段', () => {
  it('度量列和过滤列不允许密码、手机号、邮箱、Token', () => {
    expect(() => assertAnalyzableColumn('password')).toThrow(/敏感字段/);
    expect(() => assertAnalyzableColumn('phone')).toThrow(/敏感字段/);
    expect(() => assertAnalyzableColumn('email')).toThrow(/敏感字段/);
    expect(() => assertAnalyzableColumn('refresh_token')).toThrow(/敏感字段/);
    expect(() => assertAnalyzableColumn('amount')).not.toThrow();
  });

  it('自定义表达式里出现敏感字段同样拒绝', () => {
    expect(() => assertSafeExpression('MAX(password)')).toThrow(/敏感字段/);
    expect(() => assertSafeExpression('COUNT(*)')).not.toThrow();
  });
});
