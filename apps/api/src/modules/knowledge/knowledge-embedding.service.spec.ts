import { ServiceUnavailableException } from '@nestjs/common';

import { KnowledgeEmbeddingService } from './knowledge-embedding.service';

function vector(length = 1024) {
  return Array.from({ length }, () => 0.1);
}

function queryBuilder(result: unknown) {
  return {
    addSelect: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn(async () => result),
    orderBy: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
  };
}

describe('knowledgeEmbeddingService', () => {
  let models: { createQueryBuilder: jest.Mock };
  let providers: { createQueryBuilder: jest.Mock };
  let service: KnowledgeEmbeddingService;

  beforeEach(() => {
    models = {
      createQueryBuilder: jest.fn(() =>
        queryBuilder({
          key: 'qwen-embed',
          modelId: 'Qwen/Embed',
          providerId: 'p1',
        }),
      ),
    };
    providers = {
      createQueryBuilder: jest.fn(() =>
        queryBuilder({
          apiKeyCipher: null,
          baseUrl: 'https://example.com/v1',
          code: 'siliconflow',
          enabled: true,
          maxRetries: 0,
        }),
      ),
    };
    service = new KnowledgeEmbeddingService(
      models as never,
      providers as never,
      { get: jest.fn(() => 20_000) } as never,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('返回 1024 维向量', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      json: async () => ({ data: [{ embedding: vector(), index: 0 }] }),
      ok: true,
      status: 200,
    } as Response);

    await expect(service.embed(['测试'])).resolves.toEqual([vector()]);
  });

  it('维度不匹配时拒绝写入', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      json: async () => ({ data: [{ embedding: [0.1, 0.2], index: 0 }] }),
      ok: true,
      status: 200,
    } as Response);

    await expect(service.embed(['测试'])).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('未配置向量模型时给出可读错误', async () => {
    models.createQueryBuilder.mockReturnValue(queryBuilder(null));
    await expect(service.embed(['测试'])).rejects.toThrow(
      '未配置启用的向量模型',
    );
  });
});
