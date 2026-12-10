import type { AgentModelEntity } from '../entities/agent-model.entity';

import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AgentModelTestService, normalizeBaseUrl } from './model-test.service';

/** 测试用明文密钥；所有断言都要确保它不出现在 error / 异常文案里 */
const SECRET = 'sk-test-secret-6f3a9c21';

const model = {
  id: 'm1',
  key: 'standard-chat',
  modelId: 'gpt-4o',
  providerId: 'p1',
  status: 1,
} as AgentModelEntity;

const provider = {
  apiKeyCipher: SECRET,
  baseUrl: 'https://api.example.com/v1/',
  code: 'zai',
  enabled: true,
  id: 'p1',
  name: '示例供应商',
};

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
  };
}

describe('agentModelTestService 模型连通性测试', () => {
  let models: { findOne: jest.Mock };
  let providers: {
    createQueryBuilder: jest.Mock;
    getOne: jest.Mock;
  };
  let fetchMock: jest.Mock;
  let service: AgentModelTestService;

  beforeEach(() => {
    models = { findOne: jest.fn(async () => model) };
    providers = { getOne: jest.fn(), createQueryBuilder: jest.fn() };
    providers.createQueryBuilder.mockReturnValue({
      addSelect: jest.fn(() => ({
        where: jest.fn(() => ({ getOne: providers.getOne })),
      })),
    });
    providers.getOne.mockResolvedValue(provider);

    fetchMock = jest.fn();
    globalThis.fetch = fetchMock as typeof fetch;

    service = new AgentModelTestService(models as never, providers as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function expectNoSecretLeak(text: null | string | undefined = '') {
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(SECRET.slice(0, 6));
    expect(text).not.toContain(SECRET.slice(-6));
    // Authorization 头本身也不得进入对外文案
    expect(text).not.toContain('Bearer');
  }

  it('成功时返回连通、模型条数来自 body.data 数组长度，mode 为 models', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: [{ id: 'model-a' }, { id: 'model-b' }, { id: 'model-c' }],
      }),
    );

    const result = await service.test('m1');

    expect(result.ok).toBe(true);
    expect(result.mode).toBe('models');
    expect(result.modelCount).toBe(3);
    expect(result.error).toBeNull();
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/v1/models',
      expect.objectContaining({
        headers: {
          Authorization: `Bearer ${SECRET}`,
          'Content-Type': 'application/json',
        },
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('body.data 不是数组时模型条数记 0', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { data: 'not-an-array' }));

    const result = await service.test('m1');

    expect(result.ok).toBe(true);
    expect(result.mode).toBe('models');
    expect(result.modelCount).toBe(0);
  });

  it('401 归为密钥无效，文案不含密钥', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { error: 'bad key' }));

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('models');
    expect(result.error).toBe('密钥无效或无权访问该供应商');
    expectNoSecretLeak(result.error);
  });

  it('403 同样归为密钥无效或无权访问', async () => {
    fetchMock.mockResolvedValue(jsonResponse(403, {}));

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('models');
    expect(result.error).toBe('密钥无效或无权访问该供应商');
    expectNoSecretLeak(result.error);
  });

  it('其它非 2xx 只回 HTTP 状态码，不带响应体原文', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(500, { message: 'internal boom trace: secret-leak' }),
    );

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.error).toBe('供应商返回 HTTP 500');
    expect(result.error).not.toContain('internal boom');
  });

  it('中止信号归为 5 秒超时', async () => {
    const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout');
    const abortError = new Error('The operation was aborted.');
    abortError.name = 'AbortError';
    fetchMock.mockRejectedValue(abortError);

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('models');
    expect(result.error).toBe('请求超时（5 秒）');
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 5000);
  });

  it('网络连接失败归为无法连接供应商地址', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('models');
    expect(result.error).toBe('无法连接供应商地址，请检查 baseUrl');
  });

  it('密文损坏时抛 422，异常文案不含密钥', async () => {
    providers.getOne.mockResolvedValue({
      ...provider,
      apiKeyCipher: 'enc:v1:broken-value',
    });

    const err = await service.test('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = err.getResponse() as { message?: string };
    expect(body.message).toBe('密钥无法解密，请重新保存');
    expectNoSecretLeak(body.message);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('模型不存在时抛 404', async () => {
    models.findOne.mockResolvedValue(null);

    const err = await service.test('missing').catch((error) => error);

    expect(err).toBeInstanceOf(NotFoundException);
    expect((err.getResponse() as { message?: string }).message).toBe(
      '模型不存在',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('供应商不存在时抛 404', async () => {
    providers.getOne.mockResolvedValue(null);

    const err = await service.test('m1').catch((error) => error);

    expect(err).toBeInstanceOf(NotFoundException);
    expect((err.getResponse() as { message?: string }).message).toBe(
      '模型供应商不存在',
    );
  });

  it('供应商已停用抛 422，不发起探测请求', async () => {
    providers.getOne.mockResolvedValue({ ...provider, enabled: false });

    const err = await service.test('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect((err.getResponse() as { message?: string }).message).toBe(
      '供应商已停用，请先启用',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('2xx 但响应体不是 JSON 时记为不可解析', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn(async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      }),
    });

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('models');
    expect(result.error).toBe('供应商返回内容无法解析为 JSON');
  });

  // ---------- /models 不可用时降级最小对话探测 ----------

  it('/models 返回 404 时降级 chat 探测成功：mode=chat、modelCount=0、耗时来自降级请求', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { detail: 'no models' }));
    // 第二次请求刻意 sleep 20ms，用于校验耗时取的是降级那次请求
    fetchMock.mockImplementationOnce(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
      return jsonResponse(200, { choices: [{ message: {} }] });
    });

    const result = await service.test('m1');

    expect(result.ok).toBe(true);
    expect(result.mode).toBe('chat');
    expect(result.modelCount).toBe(0);
    expect(result.error).toBeNull();
    expect(result.latencyMs).toBeGreaterThanOrEqual(15);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [chatUrl, chatInit] = fetchMock.mock.calls[1];
    expect(chatUrl).toBe('https://api.example.com/v1/chat/completions');
    expect(chatInit.method).toBe('POST');
    const body = JSON.parse(String(chatInit.body)) as {
      max_tokens: number;
      messages: Array<{ content: string; role: string }>;
      model: string;
      stream: boolean;
    };
    expect(body.model).toBe(model.modelId);
    expect(body.messages).toEqual([{ content: 'ping', role: 'user' }]);
    expect(body.max_tokens).toBe(1);
    expect(body.stream).toBe(false);
    expect(chatInit.headers).toEqual({
      Authorization: `Bearer ${SECRET}`,
      'Content-Type': 'application/json',
    });
  });

  it('/models 返回 405（方法不允许）时同样降级 chat 探测成功', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(405, {}));
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { choices: [{ message: {} }] }),
    );

    const result = await service.test('m1');

    expect(result.ok).toBe(true);
    expect(result.mode).toBe('chat');
    expect(result.modelCount).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://api.example.com/v1/chat/completions',
    );
  });

  it('/models 404 且 chat 探测也 401：标记两者都失败，文案不含密钥与响应体原文', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { detail: 'no models' }));
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { error: 'bad key' }));

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('chat');
    expect(result.modelCount).toBe(0);
    expect(result.error).toContain('供应商未提供 /models 接口');
    expect(result.error).toContain('降级对话探测鉴权失败');
    expect(result.error).not.toContain('bad key');
    expectNoSecretLeak(result.error);
  });

  it('/models 404 且 chat 探测超时：文案体现降级超时（8 秒），不含响应体', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
    const abortError = new Error('The operation was aborted.');
    abortError.name = 'AbortError';
    fetchMock.mockRejectedValueOnce(abortError);

    const result = await service.test('m1');

    expect(result.ok).toBe(false);
    expect(result.mode).toBe('chat');
    expect(result.error).toBe(
      '供应商未提供 /models 接口，降级对话探测请求超时（8 秒）',
    );
    expectNoSecretLeak(result.error);
  });

  it('未配置密钥（密文为空）直接抛 422，且不发起任何 fetch', async () => {
    providers.getOne.mockResolvedValue({ ...provider, apiKeyCipher: '' });

    const err = await service.test('m1').catch((error) => error);

    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect((err.getResponse() as { message?: string }).message).toBe(
      '未配置 API Key，请先在供应商配置中填写',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // ---------- baseUrl 规范化纯函数 ----------

  describe('normalizeBaseUrl', () => {
    it.each([
      ['https://x.com/v1/chat/completions', 'https://x.com/v1'],
      ['https://x.com/v1/completions', 'https://x.com/v1'],
      ['https://x.com/v1/models', 'https://x.com/v1'],
      ['https://x.com/v1/', 'https://x.com/v1'],
      // 带 query 串的异常输入：query 被安全丢弃，不拼进新探测地址
      ['https://x.com/v1/models?api_key=abc&foo=bar', 'https://x.com/v1'],
      ['https://x.com/v1/chat/completions#frag', 'https://x.com/v1'],
    ])('输入 %s → %s', (input, expected) => {
      expect(normalizeBaseUrl(input)).toBe(expected);
    });

    it('baseUrl 误填完整 chat 路径时，探测地址仍为根 + /models', async () => {
      providers.getOne.mockResolvedValue({
        ...provider,
        baseUrl: 'https://x.com/v1/chat/completions',
      });
      fetchMock.mockResolvedValue(jsonResponse(200, { data: [] }));

      await service.test('m1');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://x.com/v1/models',
        expect.objectContaining({ method: 'GET' }),
      );
    });
  });
});
