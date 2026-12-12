import type { AgentApi } from '#/api/agent';

import { describe, expect, it } from 'vitest';

import {
  buildCreateMetricValues,
  buildDeleteSummary,
  buildMetricFormValues,
  buildMetricPayload,
  filterMetrics,
  metricBusinessLabel,
  metricLabel,
  readIssues,
} from '../model';

function metric(overrides: Partial<AgentApi.Metric> = {}): AgentApi.Metric {
  return {
    aggregation: 'custom',
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    filters: [],
    id: 'm-1',
    key: 'new_users',
    measure: null,
    name: '新增用户',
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
      aggregation: 'custom',
      dimensions: 'dept_id, username ,',
      expression: ' SUM(amount) ',
      filters: '[]',
      key: 'gmv',
      measure: '',
      name: ' 成交额 ',
      sourceTable: ' sys_log ',
      synonyms: '成交额,交易额',
      timeField: ' create_time ',
      unit: ' 元 ',
    });
    expect(payload).toMatchObject({
      aggregation: 'custom',
      dimensions: ['dept_id', 'username'],
      expression: 'SUM(amount)',
      filters: [],
      key: 'gmv',
      measure: null,
      name: '成交额',
      sourceTable: 'sys_log',
      synonyms: ['成交额', '交易额'],
      timeField: 'create_time',
      unit: '元',
    });
  });

  it('结构化口径提交聚合方式、度量列与过滤条件，不提交表达式', () => {
    const payload = buildMetricPayload({
      aggregation: 'count',
      dimensions: '',
      expression: 'ignored',
      filters: '[{"column":"status","op":"eq","value":0}]',
      key: 'failed_logins',
      measure: '*',
      name: '登录失败数',
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
      unit: '次',
    });

    expect(payload).toMatchObject({
      aggregation: 'count',
      expression: '',
      filters: [{ column: 'status', op: 'eq', value: 0 }],
      measure: '*',
    });
  });

  it('过滤条件不是合法 JSON 时抛出人话错误', () => {
    expect(() =>
      buildMetricPayload({
        aggregation: 'count',
        expression: '',
        filters: 'status=0',
        key: 'k',
        measure: '*',
        name: 'n',
        sourceTable: 'sys_user',
        timeField: 'create_time',
        unit: '人',
      }),
    ).toThrow(/合法的 JSON 数组/);
  });

  it('非计数聚合缺少度量列时拒绝', () => {
    expect(() =>
      buildMetricPayload({
        aggregation: 'sum',
        expression: '',
        filters: '[]',
        key: 'k',
        measure: '',
        name: 'n',
        sourceTable: 'sys_user',
        timeField: 'create_time',
        unit: '元',
      }),
    ).toThrow(/必须填写度量列/);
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
      aggregation: 'count',
      expression: 'COUNT(*)',
      filters: '[]',
      measure: '*',
      sourceTable: 'sys_user',
    });
  });
});

describe('metricLabel', () => {
  it('结构化口径拼出聚合与过滤条件，custom 直接显示表达式', () => {
    expect(
      metricLabel(
        metric({
          aggregation: 'count',
          expression: 'COUNT(*)',
          filters: [{ column: 'status', op: 'eq', value: 0 }],
          measure: '*',
        }),
      ),
    ).toBe('COUNT(*) WHERE status = 0');

    expect(
      metricLabel(
        metric({
          aggregation: 'count_distinct',
          expression: 'COUNT(DISTINCT t."id")',
          measure: 'id',
        }),
      ),
    ).toBe('COUNT(DISTINCT id)');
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

describe('metricBusinessLabel', () => {
  it('结构化口径输出业务摘要，不直接暴露 SQL 函数', () => {
    expect(
      metricBusinessLabel(
        metric({
          aggregation: 'count',
          dimensions: [],
          filters: [{ column: 'status', op: 'eq', value: 0 }],
          measure: '*',
        }),
      ),
    ).toBe('记录数；过滤条件：status = 0');

    expect(
      metricBusinessLabel(
        metric({
          aggregation: 'sum',
          dimensions: [],
          filters: [],
          measure: 'amount',
        }),
      ),
    ).toBe('求和（amount）');
  });

  it('自定义表达式只提示去技术映射查看', () => {
    expect(metricBusinessLabel(metric())).toContain('自定义表达式');
  });
});
