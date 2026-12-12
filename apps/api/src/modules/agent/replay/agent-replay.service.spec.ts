import type { AgentRunEntity } from '../entities/agent-run.entity';

import {
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { canSee } from '../definition/agent-definition.service';
import { AgentReplayService } from './agent-replay.service';

// 依赖模块整体替身：聊天链路会间接加载 ESM only 的 `ai` 与
// `@ai-sdk/openai-compatible`，Jest 不转译；这里只保留本次用到的方法桩。
jest.mock('../chat/chat.service', () => ({ AgentChatService: jest.fn() }));
jest.mock('../definition/agent-definition.service', () => ({
  AgentDefinitionService: jest.fn(),
  canSee: jest.fn(() => true),
}));
jest.mock('../session/agent-session.service', () => ({
  AgentSessionService: jest.fn(),
}));
jest.mock('../trace/trace.service', () => ({ AgentTraceService: jest.fn() }));

const USER = { id: 'u1', roles: ['admin'] } as never;

/** 造原运行记录 */
function makeRun(overrides: Partial<AgentRunEntity>): AgentRunEntity {
  return {
    agentKey: 'statistics',
    agentVersion: 2,
    cost: '0.010000',
    createdAt: new Date('2026-01-15T10:00:00.000Z'),
    degraded: false,
    errorCode: null,
    finishedAt: null,
    id: 'run-1',
    inputTokens: 10,
    latencyMs: 100,
    model: 'test-model',
    outputTokens: 5,
    sessionId: 's1',
    status: 'running',
    userId: 'u1',
    ...overrides,
  };
}

/** 造命中的 Agent 定义 */
function makeDefinition() {
  return {
    key: 'statistics',
    permissionScope: 'all',
    version: 2,
  } as never;
}

describe('agentReplayService', () => {
  let chat: { stream: jest.Mock };
  let definitions: { resolveVersion: jest.Mock };
  let sessions: { create: jest.Mock; listMessages: jest.Mock };
  let trace: {
    finishRun: jest.Mock;
    findRun: jest.Mock;
    routeQuestion: jest.Mock;
  };
  let config: { get: jest.Mock };
  let service: AgentReplayService;

  beforeEach(() => {
    jest.clearAllMocks();
    (canSee as jest.Mock).mockReturnValue(true);
    chat = { stream: jest.fn() };
    definitions = { resolveVersion: jest.fn() };
    sessions = { create: jest.fn(), listMessages: jest.fn() };
    trace = {
      finishRun: jest.fn(),
      findRun: jest.fn(),
      routeQuestion: jest.fn(),
    };
    config = {
      get: jest.fn((_key: string, fallback: unknown) => fallback),
    };
    service = new AgentReplayService(
      chat as never,
      definitions as never,
      sessions as never,
      trace as never,
      config as never,
    );
  });

  it('原 run 不存在时抛 404「运行记录不存在」', async () => {
    trace.findRun.mockResolvedValue(null);

    await expect(service.replay(USER, 'missing')).rejects.toThrow(
      '运行记录不存在',
    );
    expect(trace.findRun).toHaveBeenCalledWith('missing');
  });

  it('原 run 归属他人时抛 404「运行记录不存在」', async () => {
    trace.findRun.mockResolvedValue(makeRun({ userId: 'other' }));

    await expect(service.replay(USER, 'run-1')).rejects.toThrow(
      '运行记录不存在',
    );
  });

  it('原 Agent 版本已删除时抛 422「原 Agent 版本已删除，无法重放」', async () => {
    trace.findRun.mockResolvedValue(makeRun({}));
    definitions.resolveVersion.mockResolvedValue(null);

    await expect(service.replay(USER, 'run-1')).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(service.replay(USER, 'run-1')).rejects.toThrow(
      '原 Agent 版本已删除，无法重放',
    );
  });

  it('原运行没有可重放输入时抛 422「原运行没有可重放的输入」', async () => {
    trace.findRun.mockResolvedValue(makeRun({}));
    definitions.resolveVersion.mockResolvedValue(makeDefinition());
    trace.routeQuestion.mockResolvedValue(null);
    sessions.listMessages.mockResolvedValue([]);

    await expect(service.replay(USER, 'run-1')).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(service.replay(USER, 'run-1')).rejects.toThrow(
      '原运行没有可重放的输入',
    );
  });

  it('不可见的 Agent 抛 403', async () => {
    trace.findRun.mockResolvedValue(makeRun({}));
    definitions.resolveVersion.mockResolvedValue(makeDefinition());
    (canSee as jest.Mock).mockReturnValue(false);
    trace.routeQuestion.mockResolvedValue('本月登录次数');

    await expect(service.replay(USER, 'run-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('成功：新建会话写入 replayOfRunId，后台触发运行并返回新 id', async () => {
    const run = makeRun({});
    trace.findRun.mockResolvedValue(run);
    definitions.resolveVersion.mockResolvedValue(makeDefinition());
    trace.routeQuestion.mockResolvedValue('本月登录次数是多少');
    sessions.listMessages.mockResolvedValue([]);
    sessions.create.mockResolvedValue({ id: 'new-session' });
    chat.stream.mockResolvedValue({
      agentKey: 'statistics',
      agentName: '业务助手',
      runId: 'new-run',
      sessionId: 'new-session',
      stream: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    });

    const result = await service.replay(USER, 'run-1');

    expect(sessions.create).toHaveBeenCalledWith(
      'u1',
      expect.anything(),
      '本月登录次数是多少',
      'run-1',
    );
    expect(chat.stream).toHaveBeenCalledWith(
      USER,
      {
        messages: [
          {
            parts: [{ text: '本月登录次数是多少', type: 'text' }],
            role: 'user',
          },
        ],
        sessionId: 'new-session',
      },
      expect.anything(),
    );
    expect(result).toEqual({
      agentKey: 'statistics',
      agentVersion: 2,
      replayOfRunId: 'run-1',
      runId: 'new-run',
      sessionId: 'new-session',
    });
  });

  it('route span 取不到问题时回退到会话最早一条 user 消息', async () => {
    trace.findRun.mockResolvedValue(makeRun({}));
    definitions.resolveVersion.mockResolvedValue(makeDefinition());
    trace.routeQuestion.mockResolvedValue(null);
    sessions.listMessages.mockResolvedValue([
      {
        parts: [{ text: '上周失败率', type: 'text' }],
        role: 'user',
      },
      { parts: [{ text: '已统计' }], role: 'assistant' },
    ]);
    sessions.create.mockResolvedValue({ id: 'new-session' });
    chat.stream.mockResolvedValue({
      agentKey: 'statistics',
      agentName: '业务助手',
      runId: 'new-run',
      sessionId: 'new-session',
      stream: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    });

    const result = await service.replay(USER, 'run-1');

    expect(sessions.create).toHaveBeenCalledWith(
      'u1',
      expect.anything(),
      '上周失败率',
      'run-1',
    );
    expect(result.replayOfRunId).toBe('run-1');
  });

  it('后台消费正常结束后不重复落库：finishRun 只由聊天链路写', async () => {
    trace.findRun.mockResolvedValue(makeRun({}));
    definitions.resolveVersion.mockResolvedValue(makeDefinition());
    trace.routeQuestion.mockResolvedValue('本月登录次数是多少');
    sessions.listMessages.mockResolvedValue([]);
    sessions.create.mockResolvedValue({ id: 'new-session' });
    chat.stream.mockResolvedValue({
      agentKey: 'statistics',
      agentName: '业务助手',
      runId: 'new-run',
      sessionId: 'new-session',
      stream: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    });

    await service.replay(USER, 'run-1');
    // 等后台 drain 跑完
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(trace.finishRun).not.toHaveBeenCalled();
  });

  it('超时兜底：run 仍在 running 时写 failed(replay_timeout) 并中止消费', async () => {
    trace.findRun.mockResolvedValue(
      makeRun({ id: 'new-run', status: 'running' }),
    );
    const controller = new AbortController();

    await (
      service as unknown as {
        markTimedOut: (
          runId: string,
          controller: AbortController,
        ) => Promise<void>;
      }
    ).markTimedOut('new-run', controller);

    expect(trace.finishRun).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'replay_timeout',
        runId: 'new-run',
        status: 'failed',
      }),
    );
    expect(controller.signal.aborted).toBe(true);
  });

  it('超时兜底：run 已终态时不重复写', async () => {
    trace.findRun.mockResolvedValue(makeRun({ status: 'succeeded' }));
    const controller = new AbortController();

    await (
      service as unknown as {
        markTimedOut: (
          runId: string,
          controller: AbortController,
        ) => Promise<void>;
      }
    ).markTimedOut('new-run', controller);

    expect(trace.finishRun).not.toHaveBeenCalled();
  });

  it('进程销毁时中止所有后台消费并清空句柄', async () => {
    trace.findRun.mockResolvedValue(makeRun({}));
    definitions.resolveVersion.mockResolvedValue(makeDefinition());
    trace.routeQuestion.mockResolvedValue('本月登录次数');
    sessions.listMessages.mockResolvedValue([]);
    sessions.create.mockResolvedValue({ id: 'new-session' });
    chat.stream.mockResolvedValue({
      agentKey: 'statistics',
      agentName: '业务助手',
      runId: 'new-run',
      sessionId: 'new-session',
      stream: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    });

    await service.replay(USER, 'run-1');
    const drains = (
      service as unknown as {
        drains: Map<string, AbortController>;
      }
    ).drains;
    expect(drains.size).toBe(1);
    const controller = drains.get('new-run');
    await service.onModuleDestroy();
    expect(controller?.signal.aborted).toBe(true);
    expect(drains.size).toBe(0);
  });

  it('超时阈值可由配置覆盖，默认 10 分钟', () => {
    expect(config.get).toHaveBeenCalledWith(
      'AGENT_REPLAY_DRAIN_TIMEOUT_MS',
      10 * 60 * 1000,
    );
  });
});
