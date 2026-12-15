import type { RuntimeInput } from './agent-runtime.service';

import { AIMessageChunk } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

import { AgentRuntimeService } from './agent-runtime.service';

/** 按顺序吐出预设增量的假模型，数组元素是 Error 时直接抛出 */
function sequenceModel(steps: (Error | unknown[])[]) {
  let index = 0;
  return {
    stream: jest.fn(async () => {
      const step = steps[Math.min(index, steps.length - 1)] ?? [];
      index += 1;
      if (step instanceof Error) throw step;
      return (async function* generate() {
        for (const chunk of step) {
          yield chunk;
        }
      })();
    }),
  };
}

/** 一个带工具调用的增量 */
function toolCallChunk(
  name: string,
  id: string,
  args: Record<string, unknown>,
) {
  return new AIMessageChunk({
    content: '',
    tool_calls: [{ args, id, name, type: 'tool_call' }],
  });
}

/** 最小运行入参 */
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

/** 造一个只满足运行时要用的服务实例 */
function createRuntime(model: unknown, tools: Record<string, unknown> = {}) {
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
        model,
      }),
    } as never,
    { build: async () => tools } as never,
    {
      save: jest.fn(async () => ({ id: 'a1' })),
      loadRaw: jest.fn(async () => null),
    } as never,
    trace as never,
    { publish: jest.fn(async () => undefined) } as never,
  );
  return { runtime, trace, writer };
}

/** 收集写出的 chunk */
function chunksOf(writer: { write: jest.Mock }) {
  return writer.write.mock.calls.map((call) => call[0] as { type: string });
}

describe('模型流异常时的用户可见行为', () => {
  it('正常输出：文本按增量写出，最后有 finish', async () => {
    const model = sequenceModel([[new AIMessageChunk({ content: '本月' })]]);
    // 同一个模型实例连续两次 stream：先工具调用，后文本
    const { runtime, writer } = createRuntime(model);
    // 只有一次增量，这里直接断言文本块与收尾
    const result = await runtime.run(
      createInput(new AbortController().signal, writer),
    );

    const chunks = chunksOf(writer);
    expect(chunks[0]?.type).toBe('start');
    expect(chunks.some((chunk) => chunk.type === 'text-delta')).toBe(true);
    expect(chunks.some((chunk) => chunk.type === 'finish')).toBe(true);
    expect(result.status).toBe('succeeded');
    expect(result.message?.parts[0]).toMatchObject({
      text: '本月',
      type: 'text',
    });
  });

  it('模型超时：写出 data-error 与 error，不静默结束', async () => {
    const timeout = new Error('The operation timed out.');
    timeout.name = 'TimeoutError';
    const { runtime, writer } = createRuntime(sequenceModel([timeout]));

    const result = await runtime.run(
      createInput(new AbortController().signal, writer),
    );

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
    const { runtime, trace, writer } = createRuntime(sequenceModel([secret]));

    await runtime.run(createInput(new AbortController().signal, writer));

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
    const { runtime, writer } = createRuntime(sequenceModel([abort]));
    const controller = new AbortController();
    controller.abort();

    const result = await runtime.run(createInput(controller.signal, writer));

    const chunks = chunksOf(writer);
    expect(chunks.some((chunk) => chunk.type === 'data-error')).toBe(false);
    expect(chunks.some((chunk) => chunk.type === 'finish')).toBe(true);
    expect(result.status).toBe('stopped');
  });
});

describe('工具执行与 tool span', () => {
  /** 造一个永远成功的只读工具 */
  function searchTool() {
    return tool(async () => ({ rows: 3 }), {
      description: '搜索指标',
      name: 'search_metrics',
      schema: z.object({ q: z.string() }),
    });
  }

  /** 造一个必定抛错的工具 */
  function boomTool() {
    return tool(
      async () => {
        throw new Error('boom');
      },
      {
        description: '搜索指标',
        name: 'search_metrics',
        schema: z.object({ q: z.string() }),
      },
    );
  }

  /** 先发工具调用、再发文本的模型 */
  function twoStepModel() {
    return sequenceModel([
      [toolCallChunk('search_metrics', 'call_1', { q: 'x' })],
      [new AIMessageChunk({ content: '查询完成' })],
    ]);
  }

  it('工具返回结果时 tool span 记 succeeded，并把结果写回前端', async () => {
    const { runtime, trace, writer } = createRuntime(twoStepModel(), {
      search_metrics: searchTool(),
    });

    const result = await runtime.run(
      createInput(new AbortController().signal, writer),
    );

    const toolSpans = (trace.recordSpan.mock.calls as unknown[][]).filter(
      (call) => (call[0] as { type: string }).type === 'tool',
    );
    expect(toolSpans).toHaveLength(1);
    expect(toolSpans[0][0]).toMatchObject({
      name: 'tool:search_metrics',
      status: 'succeeded',
    });
    const chunks = chunksOf(writer);
    expect(chunks.some((chunk) => chunk.type === 'tool-output-available')).toBe(
      true,
    );
    expect(result.status).toBe('succeeded');
  });

  it('工具返回错误时 tool span 记 failed', async () => {
    const { runtime, trace, writer } = createRuntime(twoStepModel(), {
      search_metrics: boomTool(),
    });

    await runtime.run(createInput(new AbortController().signal, writer));

    const toolSpans = (trace.recordSpan.mock.calls as unknown[][]).filter(
      (call) => (call[0] as { type: string }).type === 'tool',
    );
    expect(toolSpans).toHaveLength(1);
    expect(toolSpans[0][0]).toMatchObject({
      name: 'tool:search_metrics',
      status: 'failed',
    });
  });
});
