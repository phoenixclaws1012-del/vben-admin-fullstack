import { BadRequestException, NotFoundException } from '@nestjs/common';

import { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import { AgentEvaluationService } from './agent-evaluation.service';

describe('agentEvaluationService 评测用例 CRUD', () => {
  let cases: {
    create: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    remove: jest.Mock;
    save: jest.Mock;
  };
  let definitions: { findOne: jest.Mock };
  let metrics: { listEnabled: jest.Mock };
  let service: AgentEvaluationService;

  beforeEach(() => {
    cases = {
      create: jest.fn((value) => value),
      find: jest.fn(async () => []),
      findOne: jest.fn(async () => null),
      remove: jest.fn(async () => ({})),
      save: jest.fn(async (value) => ({ ...value, id: 'case-1' })),
    };
    definitions = { findOne: jest.fn(async () => ({ key: 'statistics' })) };
    metrics = {
      listEnabled: jest.fn(async () => [
        { key: 'new_users', name: '新增用户', synonyms: ['新增用户'] },
        { key: 'logins', name: '登录次数', synonyms: ['登录'] },
      ]),
    };
    service = new AgentEvaluationService(
      cases as never,
      metrics as never,
      definitions as never,
    );
  });

  it('input 为空白时拒绝保存', async () => {
    await expect(
      service.createCase({
        agentKey: 'statistics',
        expected: ['new_users'],
        input: '   ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(cases.save).not.toHaveBeenCalled();
  });

  it('expected 全为空白时拒绝保存', async () => {
    await expect(
      service.createCase({
        agentKey: 'statistics',
        expected: ['  ', ''],
        input: '本月新增用户有多少',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(cases.save).not.toHaveBeenCalled();
  });

  it('expected 按 trim + 大小写不敏感去重后落库', async () => {
    await service.createCase({
      agentKey: 'statistics',
      expected: [' New_Users ', 'new_users', ' logins ', ''],
      input: '本月新增用户有多少',
    });

    expect(cases.save).toHaveBeenCalledWith(
      expect.objectContaining({ expectedMetrics: ['New_Users', 'logins'] }),
    );
  });

  it('agentKey 对应定义不存在时拒绝保存', async () => {
    definitions.findOne.mockResolvedValueOnce(null);

    await expect(
      service.createCase({
        agentKey: 'missing-agent',
        expected: ['new_users'],
        input: '本月新增用户有多少',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(cases.save).not.toHaveBeenCalled();
  });

  it('列表按 createdAt 升序，与 evaluate 取用顺序一致', async () => {
    await service.listCases('statistics');

    expect(cases.find).toHaveBeenCalledWith({
      order: { createdAt: 'ASC' },
      where: { agentKey: 'statistics' },
    });
  });

  it('更新时不允许把 agentKey 带进写入体', async () => {
    cases.findOne.mockResolvedValueOnce({
      agentKey: 'statistics',
      enabled: true,
      expectedMetrics: ['new_users'],
      input: '旧问题',
      tags: [],
    });

    await service.updateCase('case-1', {
      agentKey: 'other-agent',
      expected: ['logins'],
      input: '新问题',
    });

    const saved = cases.save.mock.calls[0]?.[0] as { agentKey: string };
    expect(saved.agentKey).toBe('statistics');
  });

  it('run 调用 evaluate 后不修改定义状态', async () => {
    const definition = {
      key: 'statistics',
      status: 'draft',
      version: 1,
    } as AgentDefinitionEntity;
    const snapshot = { ...definition };

    const report = await service.evaluate(definition);

    expect(report.applicable).toBeDefined();
    expect(definition).toEqual(snapshot);
  });
});
