import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AgentConfigService } from './agent-config.service';

describe('agentConfigService', () => {
  let tools: { find: jest.Mock };
  let models: { findOne: jest.Mock; delete: jest.Mock };
  let providers: { find: jest.Mock; findOne: jest.Mock };
  let definitions: { createQueryBuilder: jest.Mock };
  let getMany: jest.Mock;
  let service: AgentConfigService;

  const model = {
    id: 'm1',
    key: 'standard-chat',
    modelId: 'gpt-4o',
    providerId: 'p1',
    status: 1,
  };

  beforeEach(() => {
    tools = { find: jest.fn(async () => []) };
    models = { findOne: jest.fn(), delete: jest.fn() };
    providers = { find: jest.fn(async () => []), findOne: jest.fn() };
    getMany = jest.fn();
    definitions = {
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn(() => ({ getMany })),
      })),
    };
    service = new AgentConfigService(
      tools as never,
      models as never,
      providers as never,
      definitions as never,
    );
  });

  it('主模型被引用时拦截删除，返回引用它的 Agent key', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([
      {
        key: 'hr',
        model: 'standard-chat',
        fallbackModel: null,
        status: 'published',
      },
      {
        key: 'statistics',
        model: 'standard-chat',
        fallbackModel: null,
        status: 'draft',
      },
    ]);

    const err = await service.deleteModel('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = err.getResponse();
    expect(body.details.agents).toEqual(['hr', 'statistics']);
    expect(body.message).toContain('hr、statistics');
    expect(models.delete).not.toHaveBeenCalled();
  });

  it('兜底模型被引用时同样拦截删除', async () => {
    models.findOne.mockResolvedValue({ ...model });
    getMany.mockResolvedValue([
      {
        key: 'statistics',
        model: 'rag-embed',
        fallbackModel: 'standard-chat',
        status: 'published',
      },
    ]);

    const err = await service.deleteModel('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = err.getResponse();
    expect(body.details.agents).toEqual(['statistics']);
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
});
