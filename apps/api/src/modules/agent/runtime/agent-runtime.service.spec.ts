import type { RuntimeInput } from './agent-runtime.service';

import { AgentRuntimeService } from './agent-runtime.service';

// `ai` 包是 ESM，Jest 不转译；这里只替换真正会打模型的 streamText。
const mockStreamText = jest.fn();
jest.mock('./model-factory', () => ({ AgentModelFactory: jest.fn() }));
jest.mock('ai', () => ({
  stepCountIs: () => () => false,
  streamText: (...args: unknown[]) => mockStreamText(...args),
}));

/**
 * 构造一次流式抛错的假模型结果。
 *
 * @param error 流里抛出的异常
 */
function failingResult(error: unknown) {
  return {
    text: Promise.resolve(''),
    toUIMessageStream: () =>
      new ReadableStream({
        start(controller) {
          controller.error(error);
        },
      }),
    usage: Promise.resolve({
      inputTokenDetails: { cacheReadTokens: 0 },
      inputTokens: 0,
      outputTokens: 0,
    }),
  };
}

/**
 * 构造最小运行入参。
 *
 * @param signal 取消信号
 * @param writer 写入器
 */
function createInput(
  signal: AbortSignal,
  writer: { write: jest.Mock },
): RuntimeInput {
  return {
    definition: {
      fallbackModel: null,
      key: 'statistics',
      maxSteps: 4,
      model: 'test-model',
      name: '业务助手',
      systemPrompt: '你是业务助手',
      timeoutMs: 60_000,
      tokenBudget: 8000,
      toolKeys: [],
      version: 1,
    } as never,
    history: [{ role: 'user', text: '本月登录次数是多少' }],
    memories: [],
    messageId: 'm1',
    metricCatalog: 'logins（登录次数）',
    originalMessages: [],
    runId: 'run-1',
    scope: { all: true, deptIds: [], selfOnly: false, userId: 'u1' },
    sessionId: 's1',
    signal,
    state: { facts: {}, lastConclusion: null } as never,
    summary: null,
    toolCatalog: '- query_metric：取数',
    user: { id: 'u1', roles: ['admin'] } as never,
    writer: writer as never,
  };
}

/**
 * 造一个只满足运行时要用的服务实例。
 *
 * @param writer 写入器
 */
function createRuntime() {
  const writer = { write: jest.fn() };
  const trace = {
    recordLlm: jest.fn(async () => undefined),
    recordSpan: jest.fn(async () => undefined),
  };
  const runtime = new AgentRuntimeService(
    {
      resolve: async () => ({
        hasFallback: false,
        info: {
          key: 'test-model',
          priceCachedIn: 0,
          priceIn: 0,
          priceOut: 0,
        },
        model: {},
      }),
    } as never,
    { build: async () => ({}) } as never,
    {
      save: jest.fn(async () => ({ id: 'a1' })),
      loadRaw: jest.fn(async () => null),
    } as never,
    trace as never,
    { publish: jest.fn(async () => undefined) } as never,
  );
  return { runtime, trace, writer };
}

describe('模型流异常时的用户可见行为', () => {
  afterEach(() => {
    mockStreamText.mockReset();
  });

  it('模型超时：写出 data-error 与 error，不静默结束', async () => {
    const timeout = new Error('The operation timed out.');
    timeout.name = 'TimeoutError';
    mockStreamText.mockReturnValue(failingResult(timeout));
    const { runtime, writer } = createRuntime();
    const controller = new AbortController();

    const result = await runtime.run(createInput(controller.signal, writer));

    const chunks = writer.write.mock.calls.map(
      (call) => call[0] as { data?: { code?: string }; type: string },
    );
    const errorChunk = chunks.find((chunk) => chunk.type === 'data-error');
    expect(errorChunk?.data?.code).toBe('UNAVAILABLE');
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(true);
    // 仍然给前端一个 finish，表示这一轮已经结束、可以重试
    expect(chunks.some((chunk) => chunk.type === 'finish')).toBe(true);
    expect(result.status).toBe('failed');
    expect(result.errorCode).toBe('UNAVAILABLE');
  });

  it('模型抛错时补一条 failed llm span，payload 不含堆栈与凭据', async () => {
    const secret = new Error(
      'Invalid API key for https://sk-secret:token@api.example.com/v1',
    );
    secret.name = 'APICallError';
    mockStreamText.mockReturnValue(failingResult(secret));
    const { runtime, trace } = createRuntime();
    const controller = new AbortController();

    await runtime.run(createInput(controller.signal, { write: jest.fn() }));

    const failedLlm = (trace.recordSpan.mock.calls as unknown[][]).filter(
      ([call]) =>
        (call as { type: string }).type === 'llm' &&
        (call as { status: string }).status === 'failed',
    );
    expect(failedLlm).toHaveLength(1);
    const payload = (failedLlm[0][0] as { payload: Record<string, unknown> })
      .payload;
    expect(payload.errorCode).toBe('UNAVAILABLE');
    expect(String(payload.message)).not.toContain('sk-secret');
    expect(String(payload.message)).not.toContain('token');
    expect(String(payload.message)).toContain('***@');
    expect(String(payload.message)).not.toContain('\n    at ');
  });

  it('客户端中途断开：标记 stopped，不把主动取消当故障', async () => {
    const abort = new Error('The operation was aborted.');
    abort.name = 'AbortError';
    mockStreamText.mockReturnValue(failingResult(abort));
    const { runtime, writer } = createRuntime();
    const controller = new AbortController();
    controller.abort();

    const result = await runtime.run(createInput(controller.signal, writer));

    const chunks = writer.write.mock.calls.map(
      (call) => call[0] as { type: string },
    );
    expect(chunks.some((chunk) => chunk.type === 'data-error')).toBe(false);
    expect(chunks.some((chunk) => chunk.type === 'finish')).toBe(true);
    expect(result.status).toBe('stopped');
  });
});

describe('tool span 状态记录', () => {
  afterEach(() => {
    mockStreamText.mockReset();
  });

  it('工具返回错误时 tool span 记 failed', async () => {
    const { runtime, trace } = createRuntime();
    const controller = new AbortController();
    let captured: {
      onToolExecutionEnd?: (event: never) => Promise<void>;
    } = {};
    mockStreamText.mockImplementation((config) => {
      captured = config as never;
      return failingResult(new Error('boom'));
    });

    await runtime.run(createInput(controller.signal, { write: jest.fn() }));

    await captured.onToolExecutionEnd?.({
      toolCall: { input: { q: 'x' }, toolName: 'search_metrics' },
      toolExecutionMs: 5,
      toolOutput: { type: 'tool-error', error: 'boom' },
    } as never);

    const toolCalls = (trace.recordSpan.mock.calls as unknown[][]).filter(
      (call) => (call[0] as { type: string }).type === 'tool',
    );
    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0][0]).toMatchObject({
      name: 'tool:search_metrics',
      status: 'failed',
    });
  });

  it('工具返回结果时 tool span 记 succeeded', async () => {
    const { runtime, trace } = createRuntime();
    const controller = new AbortController();
    let captured: {
      onToolExecutionEnd?: (event: never) => Promise<void>;
    } = {};
    mockStreamText.mockImplementation((config) => {
      captured = config as never;
      return failingResult(new Error('boom'));
    });

    await runtime.run(createInput(controller.signal, { write: jest.fn() }));

    await captured.onToolExecutionEnd?.({
      toolCall: { input: { q: 'x' }, toolName: 'search_metrics' },
      toolExecutionMs: 5,
      toolOutput: { output: { rows: 3 }, type: 'tool-result' },
    } as never);

    const toolCalls = (trace.recordSpan.mock.calls as unknown[][]).filter(
      (call) => (call[0] as { type: string }).type === 'tool',
    );
    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0][0]).toMatchObject({
      name: 'tool:search_metrics',
      status: 'succeeded',
    });
  });
});
