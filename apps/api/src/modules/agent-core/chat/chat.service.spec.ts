import type { RuntimeResult } from '../runtime/agent-runtime.service';

import { AgentChatService, resolveRunTimeoutMs } from './chat.service';

// `ai` 包是 ESM，Jest 不转译；这里复刻最小流语义：启动即执行 execute 回调。
jest.mock('ai', () => ({
  createUIMessageStream: ({
    execute,
  }: {
    execute: (ctx: { writer: unknown }) => Promise<unknown>;
  }) =>
    new ReadableStream({
      async start(controller) {
        await execute({ writer: { write: () => undefined } });
        controller.close();
      },
    }),
}));
jest.mock('@ai-sdk/openai-compatible', () => ({
  createOpenAICompatible: () => ({}),
}));

/**
 * 构造只满足 stream() 调用链的空 mock。
 */
function emptyMock() {
  return {
    listVisible: jest.fn(async () => []),
    route: jest.fn(async () => ({ agent: null, matchedBy: 'rule', score: 1 })),
    create: jest.fn(async () => ({ id: 's1', summary: null })),
    findOwned: jest.fn(async () => ({ id: 's1', summary: null })),
    lock: jest.fn(async () => true),
    unlock: jest.fn(async () => undefined),
    countMessages: jest.fn(async () => 0),
    loadState: jest.fn(async () => ({ facts: {}, lastConclusion: null })),
    listMessages: jest.fn(async () => []),
    appendMessage: jest.fn(async () => ({ id: 'm1' })),
    saveState: jest.fn(async () => undefined),
    touch: jest.fn(async () => undefined),
    startRun: jest.fn(async () => undefined),
    recordSpan: jest.fn(async () => undefined),
    finishRun: jest.fn(async () => undefined),
    begin: jest.fn(() => ({ signal: new AbortController().signal })),
    finish: jest.fn(async () => undefined),
    migrateToMessage: jest.fn(async () => undefined),
    buildContext: jest.fn(async () => ''),
    getInfo: jest.fn(async () => ({ capabilities: {} })),
    summarize: jest.fn(async () => null),
    rewrite: jest.fn(async () => ({
      question: '总结下',
      changed: false,
      modelKey: 'm',
    })),
    resolve: jest.fn(async () => ({
      all: true,
      deptIds: [],
      selfOnly: false,
      userId: 'u1',
    })),
    summary: jest.fn(async () => ''),
    describe: jest.fn(async () => []),
    find: jest.fn(async () => []),
    reserveRequest: jest.fn(async () => undefined),
    assertBudget: jest.fn(async () => undefined),
    recordUsage: jest.fn(async () => undefined),
  };
}

const definition = (timeoutMs: number) =>
  ({
    fallbackModel: null,
    key: 'report-draft',
    maxSteps: 5,
    model: 'standard-chat',
    name: '报表助手',
    permissionScope: 'all',
    systemPrompt: '你是报表助手',
    timeoutMs,
    tokenBudget: 8000,
    toolKeys: [],
    version: 1,
  }) as never;

const user = {
  id: 'u1',
  username: 'vben',
  deptId: 'd1',
  roles: ['admin'],
} as never;

function attachmentMessage() {
  return [
    {
      role: 'user',
      parts: [
        { type: 'text', text: '总结下' },
        {
          type: 'attachment',
          data: { id: 'f1', name: '材料.md', size: 35_995 },
        },
      ],
    },
  ];
}

function plainMessage() {
  return [{ role: 'user', parts: [{ type: 'text', text: '总结下' }] }];
}

async function runStream(
  service: AgentChatService,
  messages: Record<string, unknown>[],
) {
  const started = await service.stream(
    user,
    { messages },
    new AbortController().signal,
  );
  const reader = started.stream.getReader();
  // 消费流以触发 execute 回调内的 runtime.run
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
  }
  return started;
}

describe('附件运行超时兜底', () => {
  it('纯函数：10s 定义 + 附件 → 兜底 60s', () => {
    expect(resolveRunTimeoutMs(10_000, true)).toBe(60_000);
  });

  it('纯函数：10s 定义 + 无附件 → 保持 10s', () => {
    expect(resolveRunTimeoutMs(10_000, false)).toBe(10_000);
  });

  it('纯函数：90s 定义 + 附件 → 保持 90s', () => {
    expect(resolveRunTimeoutMs(90_000, true)).toBe(90_000);
  });

  it('真实调用路径：10s 定义带附件，传给 runtime 的超时为 60s', async () => {
    const m = emptyMock();
    const runInput: Record<string, unknown> = {};
    const runtime = {
      run: jest.fn(
        async (input: Record<string, unknown>): Promise<RuntimeResult> => {
          Object.assign(runInput, input);
          return {
            message: null,
            usage: { inputTokens: 1, outputTokens: 2 },
            modelKey: 'standard-chat',
            text: 'ok',
            cost: 0,
            degradeReason: null,
            degraded: false,
            status: 'succeeded',
            unsourcedNumbers: [],
            errorCode: null,
          };
        },
      ),
    };
    const service = new AgentChatService(
      { listVisible: m.listVisible } as never,
      m as never,
      runtime as never,
      { route: m.route } as never,
      {
        startRun: m.startRun,
        recordSpan: m.recordSpan,
        finishRun: m.finishRun,
      } as never,
      { begin: m.begin, finish: m.finish } as never,
      { migrateToMessage: m.migrateToMessage } as never,
      { buildContext: m.buildContext } as never,
      { getInfo: m.getInfo } as never,
      { summarize: m.summarize } as never,
      { rewrite: m.rewrite } as never,
      { resolve: m.resolve } as never,
      { summary: m.summary } as never,
      { describe: m.describe } as never,
      { get: jest.fn(() => 'standard-chat') } as never,
      { find: m.find } as never,
      {
        reserveRequest: m.reserveRequest,
        assertBudget: m.assertBudget,
        recordUsage: m.recordUsage,
      } as never,
    );
    // 让路由命中本轮测试定义
    m.route.mockResolvedValueOnce({
      agent: definition(10_000),
      matchedBy: 'rule',
      score: 1,
    });

    await runStream(service, attachmentMessage());

    expect(runtime.run).toHaveBeenCalledTimes(1);
    expect(runInput.timeoutMs).toBe(60_000);
  });

  it('真实调用路径：10s 定义无附件，传给 runtime 的超时保持 10s', async () => {
    const m = emptyMock();
    const runInput: Record<string, unknown> = {};
    const runtime = {
      run: jest.fn(
        async (input: Record<string, unknown>): Promise<RuntimeResult> => {
          Object.assign(runInput, input);
          return {
            message: null,
            usage: { inputTokens: 1, outputTokens: 2 },
            modelKey: 'standard-chat',
            text: 'ok',
            cost: 0,
            degradeReason: null,
            degraded: false,
            status: 'succeeded',
            unsourcedNumbers: [],
            errorCode: null,
          };
        },
      ),
    };
    const service = new AgentChatService(
      { listVisible: m.listVisible } as never,
      m as never,
      runtime as never,
      { route: m.route } as never,
      {
        startRun: m.startRun,
        recordSpan: m.recordSpan,
        finishRun: m.finishRun,
      } as never,
      { begin: m.begin, finish: m.finish } as never,
      { migrateToMessage: m.migrateToMessage } as never,
      { buildContext: m.buildContext } as never,
      { getInfo: m.getInfo } as never,
      { summarize: m.summarize } as never,
      { rewrite: m.rewrite } as never,
      { resolve: m.resolve } as never,
      { summary: m.summary } as never,
      { describe: m.describe } as never,
      { get: jest.fn(() => 'standard-chat') } as never,
      { find: m.find } as never,
      {
        reserveRequest: m.reserveRequest,
        assertBudget: m.assertBudget,
        recordUsage: m.recordUsage,
      } as never,
    );
    m.route.mockResolvedValueOnce({
      agent: definition(10_000),
      matchedBy: 'rule',
      score: 1,
    });

    await runStream(service, plainMessage());

    expect(runtime.run).toHaveBeenCalledTimes(1);
    expect(runInput.timeoutMs).toBe(10_000);
  });

  it('真实调用路径：90s 定义带附件，传给 runtime 的超时保持 90s', async () => {
    const m = emptyMock();
    const runInput: Record<string, unknown> = {};
    const runtime = {
      run: jest.fn(
        async (input: Record<string, unknown>): Promise<RuntimeResult> => {
          Object.assign(runInput, input);
          return {
            message: null,
            usage: { inputTokens: 1, outputTokens: 2 },
            modelKey: 'standard-chat',
            text: 'ok',
            cost: 0,
            degradeReason: null,
            degraded: false,
            status: 'succeeded',
            unsourcedNumbers: [],
            errorCode: null,
          };
        },
      ),
    };
    const service = new AgentChatService(
      { listVisible: m.listVisible } as never,
      m as never,
      runtime as never,
      { route: m.route } as never,
      {
        startRun: m.startRun,
        recordSpan: m.recordSpan,
        finishRun: m.finishRun,
      } as never,
      { begin: m.begin, finish: m.finish } as never,
      { migrateToMessage: m.migrateToMessage } as never,
      { buildContext: m.buildContext } as never,
      { getInfo: m.getInfo } as never,
      { summarize: m.summarize } as never,
      { rewrite: m.rewrite } as never,
      { resolve: m.resolve } as never,
      { summary: m.summary } as never,
      { describe: m.describe } as never,
      { get: jest.fn(() => 'standard-chat') } as never,
      { find: m.find } as never,
      {
        reserveRequest: m.reserveRequest,
        assertBudget: m.assertBudget,
        recordUsage: m.recordUsage,
      } as never,
    );
    m.route.mockResolvedValueOnce({
      agent: definition(90_000),
      matchedBy: 'rule',
      score: 1,
    });

    await runStream(service, attachmentMessage());

    expect(runtime.run).toHaveBeenCalledTimes(1);
    expect(runInput.timeoutMs).toBe(90_000);
  });
});
