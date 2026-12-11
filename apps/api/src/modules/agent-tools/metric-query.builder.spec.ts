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
  it('部门维度翻译为部门名，按投影位置分组，避免聚合列出现在 GROUP BY', () => {
    const { sql } = buildMetricSql({
      dimension: 'dept_id',
      from: '2026-12-01',
      limit: 100,
      metric: metric(),
      scope: { all: true, deptIds: [], selfOnly: false, userId: '' },
      timeZone: 'Asia/Shanghai',
      to: '2026-12-31',
    });
    expect(sql).toContain(
      `, (SELECT COALESCE(d."name", '未分配') FROM "sys_dept" d WHERE d."id"::text = t."dept_id") AS dimension`,
    );
    expect(sql).toContain('GROUP BY 2');
    expect(sql).not.toContain('GROUP BY 1');
    expect(sql).not.toContain('t."dept_id" AS dimension');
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

  it('dept_id 关联部门表输出部门名，sys_user 子查询仍只投影三列', () => {
    const { sql } = buildMetricSql({ ...common, dimension: 'dept_id' });
    expect(sql).toContain(
      'JOIN (SELECT "id", "username", "dept_id" FROM "sys_user") u ON u."username" = t."username"',
    );
    expect(sql).toContain(
      `, (SELECT COALESCE(d."name", '未分配') FROM "sys_dept" d WHERE d."id"::text = u."dept_id") AS dimension`,
    );
    // 子查询不得带回 sys_user.status，也不整行 JOIN sys_dept，避免 42702 列名歧义
    expect(sql).not.toContain('u."status"');
    expect(sql).not.toContain('LEFT JOIN "sys_dept"');
  });

  it('username 解析到取数表 t."username"，不走用户表别名', () => {
    const { sql } = buildMetricSql({ ...common, dimension: 'username' });
    expect(sql).toContain(', t."username" AS dimension');
    expect(sql).not.toContain('u."username" AS dimension');
    expect(sql).not.toContain('LEFT JOIN "sys_dept"');
  });
});
