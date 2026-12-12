import type { AgentApi } from '#/api/agent';

import { describe, expect, it } from 'vitest';

import {
  buildCreateMetricValues,
  buildDeleteSummary,
  buildMetricFormValues,
  buildMetricPayload,
  filterMetrics,
  readIssues,
} from '../model';

function metric(overrides: Partial<AgentApi.Metric> = {}): AgentApi.Metric {
  return {
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    id: 'm-1',
    key: 'new_users',
    name: '新增用户',
    scopeTag: 'user',
    sourceTable: 'sys_user',
    status: 1,
    synonyms: ['新用户'],
    timeField: 'create_time',
    unit: '人',
    ...overrides,
  };
}

describe('filterMetrics', () => {
  it('关键词同时匹配 Key 与名称，忽略大小写', () => {
    const list = [
      metric(),
      metric({ id: 'm-2', key: 'orders', name: '订单数' }),
    ];
    expect(filterMetrics(list, { keyword: 'NEW' })).toHaveLength(1);
    expect(filterMetrics(list, { keyword: '订单' })).toHaveLength(1);
    expect(filterMetrics(list, { keyword: '不存在' })).toHaveLength(0);
  });

  it('状态筛选区分 0 与未选择', () => {
    const list = [metric(), metric({ id: 'm-2', status: 0 })];
    expect(filterMetrics(list, { status: 0 })).toHaveLength(1);
    expect(filterMetrics(list, {})).toHaveLength(2);
  });
});

describe('buildMetricPayload', () => {
  it('trim 文本、拆分同义词与维度', () => {
    const payload = buildMetricPayload({
      dimensions: 'dept_id, username ,',
      expression: ' SUM(amount) ',
      key: 'gmv',
      name: ' 成交额 ',
      scopeTag: 'log',
      sourceTable: ' sys_log ',
      synonyms: '成交额,交易额',
      timeField: ' create_time ',
      unit: ' 元 ',
    });
    expect(payload).toMatchObject({
      dimensions: ['dept_id', 'username'],
      expression: 'SUM(amount)',
      key: 'gmv',
      name: '成交额',
      sourceTable: 'sys_log',
      synonyms: ['成交额', '交易额'],
      timeField: 'create_time',
      unit: '元',
    });
  });
});

describe('buildMetricFormValues', () => {
  it('数组字段回填为逗号分隔', () => {
    const values = buildMetricFormValues(
      metric({ dimensions: ['dept_id', 'username'] }),
    );
    expect(values.dimensions).toBe('dept_id,username');
    expect(values.synonyms).toBe('新用户');
  });

  it('新增默认值带可用模板', () => {
    expect(buildCreateMetricValues()).toMatchObject({
      expression: 'COUNT(*)',
      scopeTag: 'user',
      sourceTable: 'sys_user',
    });
  });
});

describe('readIssues', () => {
  it('只保留带 field / message 的字符串项', () => {
    const issues = readIssues({
      response: {
        data: {
          details: {
            issues: [
              { field: 'expression', message: '不允许 SELECT' },
              { field: 'sourceTable' },
              'bad',
            ],
          },
        },
      },
    });
    expect(issues).toEqual([{ field: 'expression', message: '不允许 SELECT' }]);
  });

  it('非 422 结构返回空数组', () => {
    expect(readIssues(new Error('boom'))).toEqual([]);
  });
});

describe('buildDeleteSummary', () => {
  it('空目标返回空串，有目标带名称与 key', () => {
    expect(buildDeleteSummary(null)).toBe('');
    expect(buildDeleteSummary(metric())).toContain('新增用户');
    expect(buildDeleteSummary(metric())).toContain('new_users');
  });
});
