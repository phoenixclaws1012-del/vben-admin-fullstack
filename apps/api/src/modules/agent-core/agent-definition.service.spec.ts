import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AgentDefinitionService, canSee } from './agent-definition.service';

describe('agentDefinitionService', () => {
  let models: { findOne: jest.Mock };
  let repo: {
    count: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    maximum: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let runs: { find: jest.Mock; findOne: jest.Mock };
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
      count: jest.fn(async () => 1),
      create: jest.fn((value) => value),
      delete: jest.fn(),
      find: jest.fn(async () => []),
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
    runs = { find: jest.fn(async () => []), findOne: jest.fn() };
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

  it('工具不存在或已停用时拒绝保存，并列出缺失工具', async () => {
    repo.findOne.mockResolvedValue(null);
    tools.find.mockResolvedValue([{ key: 'search_metrics' }]);

    const error = await service
      .create({
        description: '统计问题',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        systemPrompt: '只回答指标问题',
        toolKeys: ['search_metrics', 'missing_tool'],
      })
      .catch((error) => error);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toContain('missing_tool');
  });

  it('兜底模型不存在或已停用时拒绝保存', async () => {
    repo.findOne.mockResolvedValue(null);
    models.findOne.mockImplementation(({ where }) =>
      where.key === 'standard-chat' ? { key: 'standard-chat' } : null,
    );

    await expect(
      service.create({
        description: '统计问题',
        fallbackModel: 'missing-fallback',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        systemPrompt: '只回答指标问题',
      }),
    ).rejects.toThrow('兜底模型 missing-fallback 不存在或已停用');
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

  it('删除全部版本时存在已发布版本则 422，且一个版本都不删', async () => {
    const v1 = { ...base, id: 'def-1', status: 'draft', version: 1 };
    const v2 = { ...base, id: 'def-2', status: 'published', version: 2 };
    repo.findOne.mockResolvedValue(v2);
    repo.find.mockResolvedValue([v1, v2]);
    runs.find.mockResolvedValue([]);

    await expect(service.removeAllVersions('def-2')).rejects.toThrow(
      '还有已发布版本 v2',
    );
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('删除全部版本时存在运行中会话则 422，并列出被占用版本', async () => {
    const v1 = { ...base, id: 'def-1', status: 'draft', version: 1 };
    const v2 = { ...base, id: 'def-2', status: 'draft', version: 2 };
    repo.findOne.mockResolvedValue(v1);
    repo.find.mockResolvedValue([v1, v2]);
    runs.find.mockResolvedValue([{ agentVersion: 2 }, { agentVersion: 1 }]);

    await expect(service.removeAllVersions('def-1')).rejects.toThrow(
      '以下版本有运行中的会话，请稍后再删除：v1、v2',
    );
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('同 key 两版本均为草稿且无运行中会话时一次删净', async () => {
    const v1 = { ...base, id: 'def-1', status: 'draft', version: 1 };
    const v2 = { ...base, id: 'def-2', status: 'draft', version: 2 };
    repo.findOne.mockResolvedValue(v1);
    repo.find.mockResolvedValue([v1, v2]);
    runs.find.mockResolvedValue([]);

    const result = await service.removeAllVersions('def-1');

    expect(result).toEqual({ deleted: 2, key: 'statistics' });
    expect(repo.delete).toHaveBeenCalledWith({ key: 'statistics' });
  });

  it('删除全部版本时 id 不存在抛 404', async () => {
    repo.findOne.mockResolvedValue(null);

    await expect(service.removeAllVersions('missing')).rejects.toThrow(
      '定义不存在',
    );
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('单版本删除已发布版本时提示版本计数与“删除全部版本”入口', async () => {
    repo.findOne.mockResolvedValue({ ...base, status: 'published' });
    repo.count.mockResolvedValue(2);

    const err = await service.remove('def-1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(err.message).toContain('v2 是已发布版本');
    expect(err.message).toContain('共有 2 个版本');
    expect(err.message).toContain('删除全部版本');
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('单版本删除被运行中会话占用时点明版本号', async () => {
    repo.findOne.mockResolvedValue({ ...base, status: 'draft', version: 1 });
    runs.findOne.mockResolvedValue({ id: 'run-1', status: 'running' });

    await expect(service.remove('def-1')).rejects.toThrow('v1 有运行中的会话');
    expect(repo.delete).not.toHaveBeenCalled();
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
