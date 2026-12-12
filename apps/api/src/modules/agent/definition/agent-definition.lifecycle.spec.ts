import {
  NotFoundException,
  RequestMethod,
  UnprocessableEntityException,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSIONS_KEY } from '../../../common/decorators';
import { AgentDefinitionService } from './agent-definition.service';
import { AgentConfigController } from './config.controller';

describe('agentDefinitionService 生命周期：删除与下线', () => {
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

  const draft = {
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
    status: 'draft',
    systemPrompt: '只回答指标问题',
    timeoutMs: 90_000,
    tokenBudget: 8000,
    toolKeys: [],
    version: 2,
  };
  const published = { ...draft, status: 'published' as const };

  beforeEach(() => {
    repo = {
      count: jest.fn(async () => 1),
      create: jest.fn((value) => value),
      delete: jest.fn(),
      find: jest.fn(async () => []),
      findOne: jest.fn(),
      maximum: jest.fn(),
      save: jest.fn(async (value) => ({ ...value })),
      update: jest.fn(),
    };
    models = { findOne: jest.fn(async () => ({ key: 'standard-chat' })) };
    tools = { find: jest.fn(async () => []) };
    evaluations = { evaluate: jest.fn() };
    runs = { find: jest.fn(async () => []), findOne: jest.fn() };
    service = new AgentDefinitionService(
      repo as never,
      models as never,
      tools as never,
      evaluations as never,
      runs as never,
    );
  });

  describe('remove 删除单版本', () => {
    it('已发布版本被拦截：422、不删行、不查运行会话', async () => {
      repo.findOne.mockResolvedValue({ ...published });

      const error = await service.remove('def-1').catch((error_) => error_);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.message).toContain('v2 是已发布版本');
      expect(error.message).toContain('删除全部版本');
      expect(repo.delete).not.toHaveBeenCalled();
      expect(runs.findOne).not.toHaveBeenCalled();
    });

    it('有运行中会话锁定该版本时拦截：422、不删行', async () => {
      repo.findOne.mockResolvedValue({ ...draft });
      runs.findOne.mockResolvedValue({ id: 'run-1', status: 'running' });

      const error = await service.remove('def-1').catch((error_) => error_);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.message).toContain('v2 有运行中的会话');
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('草稿版本删除成功，物理删行并返回 id', async () => {
      repo.findOne.mockResolvedValue({ ...draft });
      runs.findOne.mockResolvedValue(null);

      const result = await service.remove('def-1');

      expect(result).toEqual({ id: 'def-1' });
      expect(repo.delete).toHaveBeenCalledWith('def-1');
    });

    it('定义不存在时返回 404', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove('def-x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });

  describe('unpublish 下线', () => {
    it('已发布版本下线：同 key 全部转草稿，不触发发布门槛', async () => {
      repo.findOne.mockResolvedValue({ ...published });

      const result = await service.unpublish('def-1');

      // 按 key 整组回退，覆盖历史上同 key 存在多个 published 的脏数据。
      expect(repo.update).toHaveBeenCalledWith(
        { key: 'statistics' },
        { status: 'draft' },
      );
      expect(result.status).toBe('draft');
      expect(evaluations.evaluate).not.toHaveBeenCalled();
    });

    it('对草稿幂等：直接返回原行，不写库、不触发 evaluate', async () => {
      repo.findOne.mockResolvedValue({ ...draft });

      const result = await service.unpublish('def-1');

      expect(result).toEqual({ ...draft });
      expect(repo.update).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
      expect(evaluations.evaluate).not.toHaveBeenCalled();
    });

    it('定义不存在时返回 404', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.unpublish('def-x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });
  });
});

describe('agentConfigController 生命周期路由权限', () => {
  const proto = AgentConfigController.prototype as unknown as Record<
    string,
    object
  >;

  it('删除定义版本路由绑定 Agent:Definition:Edit 权限码', () => {
    const handler = proto.removeDefinition;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('definition/:id');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.DELETE,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Definition:Edit',
    ]);
  });

  it('下线定义路由绑定 Agent:Definition:Edit 权限码', () => {
    const handler = proto.unpublishDefinition;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'definition/:id/unpublish',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Definition:Edit',
    ]);
  });
});
