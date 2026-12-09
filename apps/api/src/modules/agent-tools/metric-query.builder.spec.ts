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
