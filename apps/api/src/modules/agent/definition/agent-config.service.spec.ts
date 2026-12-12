import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AgentConfigService } from './agent-config.service';

describe('agentConfigService', () => {
  let tools: {
    find: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
  };
  let toolRevisions: {
    create: jest.Mock;
    createQueryBuilder: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
  };
  let models: { findOne: jest.Mock; delete: jest.Mock };
  let providers: { find: jest.Mock; findOne: jest.Mock };
  let definitions: { createQueryBuilder: jest.Mock; find: jest.Mock };
  let getMany: jest.Mock;
  let getCount: jest.Mock;
  let service: AgentConfigService;

  const model = {
    id: 'm1',
    key: 'standard-chat',
    modelId: 'gpt-4o',
    providerId: 'p1',
    status: 1,
  };

  beforeEach(() => {
    tools = {
      find: jest.fn(async () => []),
      findOne: jest.fn(),
      save: jest.fn(async (row: unknown) => row),
    };
    const revisionQueryBuilder: {
      addSelect: jest.Mock;
      groupBy: jest.Mock;
      getRawMany: jest.Mock;
      select: jest.Mock;
    } = {
      addSelect: jest.fn(() => revisionQueryBuilder),
      groupBy: jest.fn(() => revisionQueryBuilder),
      getRawMany: jest.fn(async () => []),
      select: jest.fn(() => revisionQueryBuilder),
    };
    toolRevisions = {
      create: jest.fn((row: unknown) => row),
      createQueryBuilder: jest.fn(() => revisionQueryBuilder),
      find: jest.fn(async () => []),
      findOne: jest.fn(),
      save: jest.fn(async (row: unknown) => row),
    };
    models = { findOne: jest.fn(), delete: jest.fn() };
    providers = { find: jest.fn(async () => []), findOne: jest.fn() };
    getMany = jest.fn();
    getCount = jest.fn(async () => 0);
    const queryBuilder: {
      addOrderBy: jest.Mock;
      andWhere: jest.Mock;
      getCount: jest.Mock;
      getMany: jest.Mock;
      orderBy: jest.Mock;
      where: jest.Mock;
    } = {
      addOrderBy: jest.fn(() => queryBuilder),
      andWhere: jest.fn(() => queryBuilder),
      getCount,
      getMany,
      orderBy: jest.fn(() => queryBuilder),
      where: jest.fn(() => queryBuilder),
    };
    definitions = {
      createQueryBuilder: jest.fn(() => queryBuilder),
      find: jest.fn(async () => []),
    };
    service = new AgentConfigService(
      tools as never,
      toolRevisions as never,
      models as never,
      providers as never,
      definitions as never,
    );
  });

  it('主模型被引用时拦截删除，details 为逐版本明细', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([
      {
        fallbackModel: null,
        id: 'd1',
        key: 'hr',
        model: 'standard-chat',
        name: '人事助手',
        status: 'published',
        version: 1,
      },
      {
        fallbackModel: null,
        id: 'd2',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        status: 'draft',
        version: 1,
      },
    ]);

    const err = await service.deleteModel('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = err.getResponse();
    expect(body.details.agents).toEqual([
      {
        fallbackModel: null,
        id: 'd1',
        key: 'hr',
        model: 'standard-chat',
        name: '人事助手',
        status: 'published',
        version: 1,
      },
      {
        fallbackModel: null,
        id: 'd2',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        status: 'draft',
        version: 1,
      },
    ]);
    expect(body.message).toContain('hr v1（已发布）');
    expect(body.message).toContain('statistics v1（草稿）');
    expect(models.delete).not.toHaveBeenCalled();
  });

  it('兜底模型被引用时同样拦截删除', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([
      {
        fallbackModel: 'standard-chat',
        id: 'd2',
        key: 'statistics',
        model: 'rag-embed',
        name: '统计助手',
        status: 'published',
        version: 2,
      },
    ]);

    const err = await service.deleteModel('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = err.getResponse();
    expect(body.details.agents).toEqual([
      {
        fallbackModel: 'standard-chat',
        id: 'd2',
        key: 'statistics',
        model: 'rag-embed',
        name: '统计助手',
        status: 'published',
        version: 2,
      },
    ]);
    expect(body.message).toContain('statistics v2（已发布）');
    expect(models.delete).not.toHaveBeenCalled();
  });

  it('无引用时物理删除模型并返回主键', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([]);

    const result = await service.deleteModel('m1');

    expect(result).toBe('m1');
    expect(models.delete).toHaveBeenCalledWith('m1');
  });

  it('模型不存在时抛 404', async () => {
    models.findOne.mockResolvedValue(null);

    await expect(service.deleteModel('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(models.delete).not.toHaveBeenCalled();
  });

  it('引用明细返回逐版本字段，顺序由 SQL 按 key、version 升序', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([
      {
        fallbackModel: null,
        id: 'd2',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        status: 'draft',
        version: 1,
      },
      {
        fallbackModel: null,
        id: 'd3',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        status: 'published',
        version: 2,
      },
      {
        fallbackModel: null,
        id: 'd1',
        key: 'hr',
        model: 'standard-chat',
        name: '人事助手',
        status: 'published',
        version: 1,
      },
    ]);

    const references = await service.listReferences('m1');

    expect(references).toEqual([
      {
        fallbackModel: null,
        id: 'd2',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        status: 'draft',
        version: 1,
      },
      {
        fallbackModel: null,
        id: 'd3',
        key: 'statistics',
        model: 'standard-chat',
        name: '统计助手',
        status: 'published',
        version: 2,
      },
      {
        fallbackModel: null,
        id: 'd1',
        key: 'hr',
        model: 'standard-chat',
        name: '人事助手',
        status: 'published',
        version: 1,
      },
    ]);
  });

  it('无引用时引用明细返回空数组', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([]);

    await expect(service.listReferences('m1')).resolves.toEqual([]);
  });

  it('引用明细接口模型不存在时抛 404', async () => {
    models.findOne.mockResolvedValue(null);

    await expect(service.listReferences('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('工具列表带引用总数与已发布引用数', async () => {
    tools.find.mockResolvedValue([
      {
        deprecated: false,
        description: 'desc',
        enabled: true,
        id: 't1',
        inputSchema: {},
        key: 'query_metric',
        kind: 'read',
        name: '查指标',
        outputSchema: {},
        owner: null,
        permissionCode: null,
        riskLevel: 'low',
        updatedAt: new Date('2026-12-12T00:00:00.000Z'),
        updatedByName: null,
        version: 3,
      },
    ]);
    definitions.find.mockResolvedValue([
      { status: 'published', toolKeys: ['query_metric'] },
      { status: 'draft', toolKeys: ['query_metric', 'query_metric'] },
    ]);

    const [item] = await service.listTools();

    expect(item.referenceCount).toBe(2);
    expect(item.publishedReferenceCount).toBe(1);
    expect(item.version).toBe(3);
    expect(item.revisionCount).toBe(0);
  });

  it('停用仍被已发布 Agent 引用的工具时拦截，要求显式 force', async () => {
    tools.findOne.mockResolvedValue({
      enabled: true,
      id: 't1',
      key: 'query_metric',
    });
    getCount.mockResolvedValue(2);

    const err = await service
      .updateTool('t1', { enabled: false })
      .catch((error) => error);

    expect(err).toBeInstanceOf(ConflictException);
    expect((err as Error).message).toContain('2 个已发布 Agent');
    expect(tools.save).not.toHaveBeenCalled();
  });

  it('传入 force 后允许停用并落库', async () => {
    tools.findOne.mockResolvedValue({
      enabled: true,
      id: 't1',
      key: 'query_metric',
    });
    getCount.mockResolvedValue(2);

    await service.updateTool('t1', { enabled: false }, undefined, true);

    expect(tools.save).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false, version: 2 }),
    );
    expect(toolRevisions.save).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update', version: 2 }),
    );
  });

  it('没有已发布引用时直接停用，不要求 force', async () => {
    tools.findOne.mockResolvedValue({
      enabled: true,
      id: 't1',
      key: 'query_metric',
    });
    getCount.mockResolvedValue(0);

    await service.updateTool('t1', { enabled: false });

    expect(tools.save).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('回滚生成新版本并记录来源版本', async () => {
    tools.findOne.mockResolvedValue({
      deprecated: false,
      description: 'new',
      enabled: true,
      id: 't1',
      key: 'query_metric',
      owner: 'alice',
      riskLevel: 'high',
      version: 3,
    });
    toolRevisions.findOne.mockResolvedValue({
      snapshot: {
        deprecated: true,
        description: 'old',
        enabled: false,
        owner: 'bob',
        riskLevel: 'medium',
      },
      toolId: 't1',
      version: 1,
    });

    await service.rollbackTool('t1', 1, undefined, true);

    expect(tools.save).toHaveBeenCalledWith(
      expect.objectContaining({
        deprecated: true,
        description: 'old',
        enabled: false,
        owner: 'bob',
        riskLevel: 'medium',
        version: 4,
      }),
    );
    expect(toolRevisions.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'rollback',
        sourceVersion: 1,
        version: 4,
      }),
    );
  });

  it('回滚到停用版本且仍有已发布引用时要求 force', async () => {
    tools.findOne.mockResolvedValue({
      enabled: true,
      id: 't1',
      key: 'query_metric',
      version: 2,
    });
    toolRevisions.findOne.mockResolvedValue({
      snapshot: { enabled: false },
      toolId: 't1',
      version: 1,
    });
    getCount.mockResolvedValue(3);

    const err = await service.rollbackTool('t1', 1).catch((error) => error);

    expect(err).toBeInstanceOf(ConflictException);
    expect((err as Error).message).toContain('3 个已发布 Agent');
    expect(tools.save).not.toHaveBeenCalled();
  });
});
