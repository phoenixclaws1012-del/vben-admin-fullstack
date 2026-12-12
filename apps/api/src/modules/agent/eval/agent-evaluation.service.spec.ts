import type { MetricDefinitionEntity } from '../entities/metric-definition.entity';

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
