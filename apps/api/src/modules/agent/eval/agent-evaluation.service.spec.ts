import type { MetricDefinitionEntity } from '../entities/metric-definition.entity';

import { ConflictException } from '@nestjs/common';

import { AgentEvaluationService } from './agent-evaluation.service';

describe('agentEvaluationService', () => {
  const metrics = [
    {
      key: 'new_users',
      name: '新增用户数',
      synonyms: ['新增用户', '注册数'],
    },
    {
      key: 'logins',
      name: '登录次数',
      synonyms: ['登录'],
    },
  ] as unknown as MetricDefinitionEntity[];

  function createService(cases: Record<string, unknown>[]) {
    const repo = { find: jest.fn(async () => cases) };
    const catalog = { listEnabled: jest.fn(async () => metrics) };
    return new AgentEvaluationService(repo as never, catalog as never);
  }

  it('全部命中时通过率为 1', async () => {
    const service = createService([
      {
        expectedMetrics: ['new_users'],
        input: '本月新增用户有多少',
      },
      { expectedMetrics: ['logins'], input: '上周登录次数' },
    ]);

    const report = await service.evaluate({
      key: 'statistics',
    } as never);

    expect(report.applicable).toBe(true);
    expect(report.accuracy).toBe(1);
    expect(report.passed).toBe(2);
  });

  it('选错指标时返回失败明细', async () => {
    const service = createService([
      { expectedMetrics: ['new_users'], input: '本月新增用户有多少' },
      { expectedMetrics: ['new_users'], input: '上周登录次数' },
    ]);

    const report = await service.evaluate({
      key: 'statistics',
    } as never);

    expect(report.accuracy).toBe(0.5);
    expect(report.failures).toHaveLength(1);
    expect(report.failures[0]?.picked).toBe('logins');
  });

  it('没有启用用例时标记为不适用', async () => {
    const service = createService([]);

    const report = await service.evaluate({
      key: 'statistics',
    } as never);

    expect(report.applicable).toBe(false);
    expect(report.total).toBe(0);
  });
});

describe('agentEvaluationService 指标评测治理', () => {
  const catalogMetrics = [
    { key: 'new_users', name: '新增用户数', synonyms: [] },
    { key: 'logins', name: '登录次数', synonyms: [] },
  ] as unknown as MetricDefinitionEntity[];

  function createWriteService(cases: Record<string, unknown>[] = []) {
    const repo = {
      create: jest.fn((input: Record<string, unknown>) => input),
      find: jest.fn(async () => cases),
      save: jest.fn(async (row: Record<string, unknown>) => ({
        ...row,
        id: `case-${cases.length + 1}`,
      })),
    };
    const catalog = { listEnabled: jest.fn(async () => catalogMetrics) };
    const definitions = {
      findOne: jest.fn(async () => ({ key: 'statistics' })),
    };
    return new AgentEvaluationService(
      repo as never,
      catalog as never,
      definitions as never,
    );
  }

  it('统计每个指标被多少条用例引用', async () => {
    const service = createWriteService([
      { expectedMetrics: ['new_users'], input: 'a' },
      { expectedMetrics: ['new_users', 'logins'], input: 'b' },
      { expectedMetrics: ['logins'], input: 'c' },
    ]);

    const counts = await service.countCasesByMetrics(['new_users', 'logins']);
    expect(counts.get('new_users')).toBe(2);
    expect(counts.get('logins')).toBe(2);
  });

  it('被评测引用时拒绝删除指标', async () => {
    const service = createWriteService([
      { expectedMetrics: ['new_users'], input: 'a' },
    ]);

    await expect(
      service.assertMetricDeletable('new_users'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('按指标生成总量、分组、趋势三条用例，并跳过已存在输入', async () => {
    const service = createWriteService([
      {
        expectedMetrics: ['new_users'],
        input: '本月新增用户数是多少',
      },
    ]);

    const result = await service.createMetricCases(
      { key: 'new_users', name: '新增用户数' },
      'statistics',
    );

    expect(result.created).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.items.map((item) => item.input)).toEqual([
      '按部门看新增用户数',
      '近 7 天新增用户数趋势',
    ]);
  });
});
