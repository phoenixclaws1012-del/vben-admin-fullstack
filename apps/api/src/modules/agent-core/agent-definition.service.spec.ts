import { BadRequestException } from '@nestjs/common';

import { AgentDefinitionService, canSee } from './agent-definition.service';

describe('agentDefinitionService', () => {
  let models: { findOne: jest.Mock };
  let repo: {
    create: jest.Mock;
    delete: jest.Mock;
    findOne: jest.Mock;
    maximum: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let runs: { findOne: jest.Mock };
  let service: AgentDefinitionService;
  let tools: { find: jest.Mock };
  let evaluations: { evaluate: jest.Mock };

  const base = {
    description: '统计问题',
    fallbackModel: null,
    id: 'def-1',
    key: 'statistics',
    knowledgeDomains: [],
    maxSteps: 5,
    model: 'standard-chat',
    name: '统计助手',
    permissionScope: 'all',
    routingKeywords: ['指标'],
    status: 'published',
    systemPrompt: '只回答指标问题',
    timeoutMs: 90_000,
    tokenBudget: 8000,
    toolKeys: [],
    version: 2,
  };

  beforeEach(() => {
    repo = {
      create: jest.fn((value) => value),
      delete: jest.fn(),
      findOne: jest.fn(),
      maximum: jest.fn(),
      save: jest.fn(async (value) => ({ ...value, id: 'def-2' })),
      update: jest.fn(),
    };
    models = { findOne: jest.fn(async () => ({ key: 'standard-chat' })) };
    tools = { find: jest.fn(async () => []) };
    evaluations = {
      evaluate: jest.fn(async () => ({
        accuracy: 1,
        applicable: true,
        failures: [],
        passed: 5,
        total: 5,
      })),
    };
    runs = { findOne: jest.fn() };
    service = new AgentDefinitionService(
      repo as never,
      models as never,
      tools as never,
      evaluations as never,
      runs as never,
    );
  });

  it('编辑已发布版本时派生下一个草稿', async () => {
    repo.findOne.mockResolvedValue({ ...base });
    repo.maximum.mockResolvedValue(2);

    const result = await service.update('def-1', { name: '统计助手 v2' });

    expect(result.status).toBe('draft');
    expect(result.version).toBe(3);
    expect(result.name).toBe('统计助手 v2');
    expect(repo.save).toHaveBeenCalled();
  });

  it('模型不存在时拒绝保存', async () => {
    repo.findOne.mockResolvedValue(null);
    models.findOne.mockResolvedValue(null);

    await expect(
      service.create({
        description: '统计问题',
        key: 'statistics',
        model: 'missing-model',
        name: '统计助手',
        systemPrompt: '只回答指标问题',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('向量模型不能作为 Agent 主模型', async () => {
    repo.findOne.mockResolvedValue(null);
    models.findOne.mockResolvedValue({
      capabilities: { embedding: true },
      key: 'embed-1024',
    });

    await expect(
      service.create({
        description: '统计问题',
        key: 'statistics',
        model: 'embed-1024',
        name: '统计助手',
        systemPrompt: '只回答指标问题',
      }),
    ).rejects.toThrow('向量模型');
  });

  it('工具超过 8 个时拒绝保存', async () => {
    repo.findOne.mockResolvedValue(null);

    await expect(
      service.create({
        description: '统计问题',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        systemPrompt: '只回答指标问题',
        toolKeys: Array.from({ length: 9 }, (_, index) => `tool_${index}`),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('golden set 未过 85% 时拒绝发布', async () => {
    repo.findOne.mockResolvedValue({ ...base });
    evaluations.evaluate.mockResolvedValue({
      accuracy: 0.5,
      applicable: true,
      failures: [
        {
          expected: ['new_users'],
          input: '本月新增用户',
          passed: false,
          picked: 'logins',
        },
      ],
      passed: 1,
      total: 2,
    });

    await expect(service.publish('def-1')).rejects.toThrow('golden set 未通过');
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('没有启用用例时放行发布', async () => {
    repo.findOne.mockResolvedValue({ ...base });
    evaluations.evaluate.mockResolvedValue({
      accuracy: 0,
      applicable: false,
      failures: [],
      passed: 0,
      total: 0,
    });

    const result = await service.publish('def-1');

    expect(result.status).toBe('published');
  });
});

describe('canSee', () => {
  const user = (roles: string[], deptId?: string) => ({
    deptId: deptId ?? null,
    id: 'user-1',
    name: '测试用户',
    roles,
    username: 'tester',
  });

  it('超管跨过角色与部门范围', () => {
    expect(canSee('role:admin,role:analyst', user(['super']))).toBe(true);
    expect(canSee('dept:dept-1', user(['super']))).toBe(true);
  });

  it('普通用户仍按角色与部门判断', () => {
    expect(canSee('role:admin', user(['user']))).toBe(false);
    expect(canSee('role:admin,role:analyst', user(['analyst']))).toBe(true);
    expect(canSee('dept:dept-1', user(['user'], 'dept-1'))).toBe(true);
    expect(canSee('all', user(['user']))).toBe(true);
  });
});
