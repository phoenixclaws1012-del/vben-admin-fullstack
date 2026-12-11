import type { MetricDefinitionEntity } from '../agent-core/entities/metric-definition.entity';

import { buildMetricSql } from './metric-query.builder';

/** 只填组 SQL 会用到的字段 */
function metric(): MetricDefinitionEntity {
  return {
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    key: 'new_users',
    name: '新增用户数',
    scopeTag: 'user',
    sourceTable: 'sys_user',
    timeField: 'create_time',
  } as MetricDefinitionEntity;
}

describe('指标 SQL 组装', () => {
  it('维度列按投影位置分组，避免聚合列出现在 GROUP BY', () => {
    const { sql } = buildMetricSql({
      dimension: 'dept_id',
      from: '2026-12-01',
      limit: 100,
      metric: metric(),
      scope: { all: true, deptIds: [], selfOnly: false, userId: '' },
      timeZone: 'Asia/Shanghai',
      to: '2026-12-31',
    });
    expect(sql).toContain(', t."dept_id" AS dimension');
    expect(sql).toContain('GROUP BY 2');
    expect(sql).not.toContain('GROUP BY 1');
  });
});

describe('log 分支维度列解析', () => {
  function logMetric(): MetricDefinitionEntity {
    return {
      dimensions: ['dept_id', 'username'],
      expression: 'COUNT(*)',
      key: 'logins',
      name: '登录次数',
      scopeTag: 'log',
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
    } as MetricDefinitionEntity;
  }

  const common = {
    from: '2026-12-01',
    limit: 100,
    metric: logMetric(),
    scope: { all: true, deptIds: [], selfOnly: false, userId: '' },
    timeZone: 'Asia/Shanghai',
    to: '2026-12-31',
  };

  it('dept_id 解析到关联用户表 u."dept_id"，并带出 sys_user 子查询 JOIN', () => {
    const { sql } = buildMetricSql({ ...common, dimension: 'dept_id' });
    expect(sql).toContain(
      'JOIN (SELECT "id", "username", "dept_id" FROM "sys_user") u ON u."username" = t."username"',
    );
    expect(sql).toContain(', u."dept_id" AS dimension');
    expect(sql).not.toContain('t."dept_id"');
  });

  it('username 解析到取数表 t."username"，不走用户表别名', () => {
    const { sql } = buildMetricSql({ ...common, dimension: 'username' });
    expect(sql).toContain(', t."username" AS dimension');
    expect(sql).not.toContain('u."username" AS dimension');
  });
});
