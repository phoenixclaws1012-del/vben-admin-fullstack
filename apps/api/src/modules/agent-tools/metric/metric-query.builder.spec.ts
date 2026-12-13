import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';

import { buildMetricSql } from './metric-query.builder';

/** 只填组 SQL 会用到的字段 */
function metric(
  overrides: Partial<MetricDefinitionEntity> = {},
): MetricDefinitionEntity {
  return {
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    key: 'new_users',
    name: '新增用户数',
    sourceTable: 'sys_user',
    timeField: 'create_time',
    ...overrides,
  } as MetricDefinitionEntity;
}

const allScope = { all: true, deptIds: [], selfOnly: false, userId: 'u1' };

const common = {
  from: '2026-12-01',
  limit: 100,
  scope: allScope,
  timeZone: 'Asia/Shanghai',
  to: '2026-12-31',
};

describe('指标 SQL 组装：用户表自带归属列', () => {
  it('部门维度翻译为部门名，按投影位置分组，避免聚合列出现在 GROUP BY', () => {
    const { sql } = buildMetricSql({
      ...common,
      dimension: 'dept_id',
      metric: metric(),
    });
    expect(sql).toContain(
      `, (SELECT COALESCE(d."name", '未分配') FROM "sys_dept" d WHERE d."id"::text = t."dept_id") AS dimension`,
    );
    expect(sql).toContain('GROUP BY 3');
    expect(sql).not.toContain('GROUP BY 1');
    expect(sql).not.toContain('t."dept_id" AS dimension');
    // 披露控制按不同主体数统计，主体列随表策略走
    expect(sql).toContain('COUNT(DISTINCT t."id")::int AS __subjects');
    // 自带归属列的表不需要关联用户表
    expect(sql).not.toContain('LEFT JOIN');
  });

  it('本人范围过滤主键，部门范围过滤部门数组', () => {
    const self = buildMetricSql({
      ...common,
      metric: metric(),
      scope: { all: false, deptIds: [], selfOnly: true, userId: 'u9' },
    });
    expect(self.sql).toContain('t."id" = $4::uuid');
    expect(self.params).toEqual([
      '2026-12-01',
      '2026-12-31',
      'Asia/Shanghai',
      'u9',
    ]);

    const dept = buildMetricSql({
      ...common,
      metric: metric(),
      scope: {
        all: false,
        deptIds: ['d1', 'd2'],
        selfOnly: false,
        userId: 'u9',
      },
    });
    expect(dept.sql).toContain('t."dept_id" = ANY($4::text[])');
    expect(dept.params[3]).toEqual(['d1', 'd2']);
  });
});

describe('指标 SQL 组装：按不可变主键关联用户表', () => {
  function logMetric(): MetricDefinitionEntity {
    return metric({
      dimensions: ['dept_id', 'username'],
      key: 'logins',
      name: '登录次数',
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
    });
  }

  it('关联键是 user_id，用户名不参与关联', () => {
    const { sql } = buildMetricSql({ ...common, metric: logMetric() });
    expect(sql).toContain(
      'LEFT JOIN (SELECT "id", "dept_id" FROM "sys_user") u ON u."id" = t."user_id"',
    );
    expect(sql).not.toContain('u."username" = t."username"');
    // 子查询不得带回 sys_user.status，避免 42702 列名歧义
    expect(sql).not.toContain('u."status"');
    expect(sql).not.toContain('LEFT JOIN "sys_dept"');
    // 事件表的主体列是 user_id，统计涉及人数而不是行数
    expect(sql).toContain('COUNT(DISTINCT t."user_id")::int AS __subjects');
  });

  it('部门维度取关联后的 u."dept_id"，用户名维度取事件发生时的 t."username"', () => {
    const byDept = buildMetricSql({
      ...common,
      dimension: 'dept_id',
      metric: logMetric(),
    });
    expect(byDept.sql).toContain(
      `, (SELECT COALESCE(d."name", '未分配') FROM "sys_dept" d WHERE d."id"::text = u."dept_id") AS dimension`,
    );

    const byUser = buildMetricSql({
      ...common,
      dimension: 'username',
      metric: logMetric(),
    });
    expect(byUser.sql).toContain(', t."username" AS dimension');
    expect(byUser.sql).not.toContain('u."username" AS dimension');
  });

  it('全局口径仍走 LEFT JOIN：主体被删除的历史记录不因关联丢失', () => {
    const { sql } = buildMetricSql({ ...common, metric: logMetric() });
    expect(sql).toContain('LEFT JOIN');
    expect(sql).toContain('AND TRUE');
  });

  it('本人 / 部门范围都落在关联出来的用户行上', () => {
    const self = buildMetricSql({
      ...common,
      metric: logMetric(),
      scope: { all: false, deptIds: [], selfOnly: true, userId: 'u9' },
    });
    expect(self.sql).toContain('u."id" = $4::uuid');

    const dept = buildMetricSql({
      ...common,
      metric: logMetric(),
      scope: { all: false, deptIds: ['d1'], selfOnly: false, userId: 'u9' },
    });
    expect(dept.sql).toContain('u."dept_id" = ANY($4::text[])');
  });

  it('任务表 operator_id 为文本，按文本比较；用户名维度落到操作人姓名', () => {
    const transfer = metric({
      dimensions: ['dept_id', 'username'],
      key: 'transfers',
      name: '导出任务数',
      sourceTable: 'sys_transfer_task',
      timeField: 'create_time',
    });
    const { sql } = buildMetricSql({
      ...common,
      dimension: 'username',
      metric: transfer,
    });
    expect(sql).toContain('u."id"::text = t."operator_id"');
    expect(sql).toContain(', t."operator_name" AS dimension');
  });
});

describe('指标 SQL 组装：维度白名单', () => {
  it('未登记的维度直接拒绝，并列出该表可用维度', () => {
    expect(() =>
      buildMetricSql({ ...common, dimension: 'role', metric: metric() }),
    ).toThrow(/未知维度：role，sys_user 当前仅支持 dept_id \/ username/);
  });
});

describe('指标 SQL 组装：结构化语义', () => {
  it('聚合方式与度量列编译成表达式，过滤值参数化并后移范围参数', () => {
    const built = buildMetricSql({
      ...common,
      metric: metric({
        aggregation: 'count',
        expression: 'COUNT(t."id")',
        filters: [{ column: 'status', op: 'eq', value: 0 }],
        measure: 'id',
      }),
      scope: { all: false, deptIds: ['d1'], selfOnly: false, userId: 'u1' },
    });

    expect(built.sql).toContain('COUNT(t."id") AS value');
    expect(built.sql).toContain('t."status" = $4');
    // 过滤条件占掉 $4，数据范围从 $5 开始
    expect(built.sql).toContain('t."dept_id" = ANY($5::text[])');
    expect(built.params).toEqual([
      '2026-12-01',
      '2026-12-31',
      'Asia/Shanghai',
      0,
      ['d1'],
    ]);
  });

  it('结构化为 count_distinct 时按真实列去重', () => {
    const built = buildMetricSql({
      ...common,
      metric: metric({
        aggregation: 'count_distinct',
        expression: 'COUNT(DISTINCT t."id")',
        measure: 'id',
      }),
    });

    expect(built.sql).toContain('COUNT(DISTINCT t."id") AS value');
  });
});

describe('指标 SQL 组装：时间序列', () => {
  it('按周分桶，桶按升序返回，披露主体数与总量一致', () => {
    const { sql } = buildMetricSql({
      ...common,
      grain: 'week',
      metric: metric(),
    });
    expect(sql).toContain(
      `to_char(date_trunc('week', (t."create_time" AT TIME ZONE $3)), 'YYYY-MM-DD') AS bucket`,
    );
    expect(sql).toContain('GROUP BY 3');
    expect(sql).toContain('ORDER BY bucket ASC');
    expect(sql).toContain('COUNT(DISTINCT t."id")::int AS __subjects');
  });

  it('粒度和维度同时出现直接拒绝', () => {
    expect(() =>
      buildMetricSql({
        ...common,
        dimension: 'dept_id',
        grain: 'day',
        metric: metric(),
      }),
    ).toThrow(/时间粒度与分组维度不能同时使用/);
  });
});
