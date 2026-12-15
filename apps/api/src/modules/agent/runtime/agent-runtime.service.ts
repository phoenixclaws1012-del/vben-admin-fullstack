import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type {
  AIMessageChunk,
  BaseMessage,
  MessageContent,
} from '@langchain/core/messages';
import type { UIMessage, UIMessageStreamWriter } from 'ai';

import type {
  AgentArtifact,
  AgentDataParts,
  AgentMessageMetadata,
} from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { ToolRunContext } from '../../agent-tools/tool/context';
import type { ResolvedDataScope } from '../../data-scope/data-scope.service';
import type { ContextTurn } from '../context/context-builder';
import type { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import type { AgentSessionState } from '../session/session-key';
import type { TokenUsage } from '../trace/trace.service';

import {
  AIMessage,
  HumanMessage,
  isAIMessage,
  isToolMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { Injectable, Logger } from '@nestjs/common';

import { ToolRegistryService } from '../../agent-tools/tool/registry.service';
import { AgentArtifactService } from '../artifact/artifact.service';
import { AgentStreamHub } from '../chat/stream-hub';
import { buildContext } from '../context/context-builder';
import { AgentTraceService } from '../trace/trace.service';
import { mapError } from './error-mapper';
import { AgentModelFactory, describeError, isRetryable } from './model-factory';
import { toNumbers, verifyNumericProvenance } from './numeric-provenance';
import { AgentUiStream } from './ui-stream';

/** 前端消息类型 */
export type AgentUIMessage = UIMessage<AgentMessageMetadata, AgentDataParts>;

/** 运行入参 */
export interface RuntimeInput {
  /** 命中的定义 */
  definition: AgentDefinitionEntity;
  /** 会话 ID */
  sessionId: string;
  /** 助手消息 ID，artifact 挂在它上面 */
  messageId: string;
  /** run ID，同时是 traceId */
  runId: string;
  /** 当前用户 */
  user: AuthUser;
  /** 已确认槽位 */
  state: AgentSessionState;
  /** 滚动摘要 */
  summary: null | string;
  /** 长期记忆 */
  memories: { key: string; value: unknown }[];
  /** 已解析的数据范围 */
  scope: ResolvedDataScope;
  /** 历史对话（最后一条是当前问题） */
  history: ContextTurn[];
  /** 工具目录文本 */
  toolCatalog: string;
  /** 指标目录文本 */
  metricCatalog: string;
  /** 客户端原始消息，持久化模式要用 */
  originalMessages: AgentUIMessage[];
  /** 本轮运行超时（ms）；不传则用定义的 timeoutMs */
  timeoutMs?: number;
  /** UI chunk 写入器 */
  writer: UIMessageStreamWriter<AgentUIMessage>;
  /** 客户端取消信号 */
  signal: AbortSignal;
}

/** 运行结果 */
export interface RuntimeResult {
  /** 对外错误码 */
  errorCode: null | string;
  /** 是否降级 */
  degraded: boolean;
  /** 降级原因，只进 trace */
  degradeReason: null | string;
  /** 成本（元） */
  cost: number;
  /** 实际使用的模型 key */
  modelKey: string;
  /** 最终文本 */
  text: string;
  /** 用量 */
  usage: TokenUsage;
  /** 产出或更新后的助手消息 */
  message: AgentUIMessage | null;
  /** 状态 */
  status: 'failed' | 'stopped' | 'succeeded';
  /** 回答里无法溯源的数值 */
  unsourcedNumbers: string[];
}

/**
 * Agent 运行时。
 *
 * 与具体 Agent 无关：模型、工具、预算全部来自定义表。
 * 编排用 LangGraph 的 `StateGraph`（agent ↔ tools 循环），
 * 模型调用、流式增量、步数上限、降级、数值溯源都在这里收敛，
 * 产出通过 `AgentUiStream` 翻成 useChat 协议。
 */
@Injectable()
export class AgentRuntimeService {
  private readonly logger = new Logger(AgentRuntimeService.name);

  constructor(
    private readonly models: AgentModelFactory,
    private readonly tools: ToolRegistryService,
    private readonly artifacts: AgentArtifactService,
    private readonly trace: AgentTraceService,
    private readonly hub: AgentStreamHub,
  ) {}

  /**
   * 跑完一次对话。
   *
   * @param input 运行入参
   */
  async run(input: RuntimeInput): Promise<RuntimeResult> {
    const startedAt = new Date();
    const effectiveTimeoutMs = input.timeoutMs ?? input.definition.timeoutMs;
    const maxSteps = Math.max(1, input.definition.maxSteps);
    let degraded = false;
    let degradeReason: null | string = null;
    const numbers: string[] = [];
    const artifacts: AgentArtifact[] = [];
    let usage: TokenUsage = {
      cachedInputTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
    };
    let step = 0;

    const resolved = await this.models.resolve(
      input.definition.model,
      input.definition.fallbackModel,
    );

    const toolContext: ToolRunContext = {
      budget: {
        maxSteps,
        timeoutMs: effectiveTimeoutMs,
        tokenBudget: input.definition.tokenBudget,
      },
      clarify: { used: false },
      emitArtifact: (artifact) => {
        artifacts.push(artifact);
        input.writer.write({
          data: artifact,
          type: 'data-artifact',
        });
      },
      emitStage: (label, toolKey) => {
        input.writer.write({
          data: { label, stage: toolKey ? 'tool' : 'context', toolKey },
          transient: true,
          type: 'data-stage',
        });
      },
      loadArtifact: (id) => this.artifacts.loadRaw(id),
      messageId: input.messageId,
      recordNumbers: (values) => {
        for (const value of values) {
          numbers.push(...toNumbers(String(value)));
        }
      },
      saveArtifact: async (artifact) => {
        const saved = await this.artifacts.save({
          messageId: input.messageId,
          payload: artifact.payload,
          rowCount: artifact.rowCount,
          sessionId: input.sessionId,
          type: artifact.type,
        });
        return saved.id;
      },
      scope: input.scope,
      sessionId: input.sessionId,
      timeZone: 'Asia/Shanghai',
      traceId: input.runId,
      user: input.user,
    };

    const tools = await this.tools.build(
      input.definition.toolKeys ?? [],
      toolContext,
    );
    const toolList = Object.values(tools);
    const context = buildContext({
      facts: input.state.facts,
      history: input.history,
      lastConclusion: input.state.lastConclusion,
      memories: input.memories,
      metricCatalog: input.metricCatalog,
      summary: input.summary,
      systemPrompt: input.definition.systemPrompt,
      tokenBudget: input.definition.tokenBudget,
      toolCatalog: input.toolCatalog,
    });

    const abortSignal = AbortSignal.any([
      input.signal,
      AbortSignal.timeout(effectiveTimeoutMs),
    ]);
    const ui = new AgentUiStream(input.writer, input.messageId);
    ui.start();
    toolContext.emitStage('正在理解问题');

    /** 工具调用起点，用于 tool span 的耗时与入参 */
    const toolStarts = new Map<
      string,
      { input: unknown; name: string; startedAt: Date }
    >();
    /** 当前这一步是否已经流出文本，决定能否切兜底 */
    let streamedThisStep = false;

    const agentNode = async (state: typeof MessagesAnnotation.State) => {
      step += 1;
      const stepStartedAt = new Date();
      streamedThisStep = false;

      const streamOnce = async (model: BaseChatModel) => {
        const runnable =
          toolList.length > 0 && typeof model.bindTools === 'function'
            ? model.bindTools(toolList)
            : model;
        let accumulated: AIMessageChunk | undefined;
        const stream = await runnable.stream(state.messages, {
          signal: abortSignal,
        });
        for await (const chunk of stream) {
          // 增量必须用 concat 合并（工具调用参数会跨 chunk 拼接）
          // oxlint-disable-next-line unicorn/prefer-spread
          accumulated = accumulated ? accumulated.concat(chunk) : chunk;
          const text = textOf(chunk.content);
          if (text) {
            streamedThisStep = true;
            ui.text(text);
          }
        }
        return accumulated;
      };

      let accumulated: AIMessageChunk | undefined;
      try {
        accumulated = await streamOnce(resolved.model);
      } catch (error) {
        // 只在还没出字时切兜底，避免半截答案拼接；用户主动中止不重试
        if (
          resolved.fallback &&
          !streamedThisStep &&
          !abortSignal.aborted &&
          isRetryable(error)
        ) {
          degraded = true;
          degradeReason = describeError(error);
          this.logger.warn(
            `模型 ${resolved.info.key} 失败，改用兜底模型：${degradeReason}`,
          );
          accumulated = await streamOnce(resolved.fallback);
        } else {
          throw error;
        }
      }

      ui.endText();
      const message = toAiMessage(accumulated, step);
      const stepUsage = usageOf(accumulated);
      usage = {
        cachedInputTokens:
          (usage.cachedInputTokens ?? 0) + (stepUsage.cachedInputTokens ?? 0),
        inputTokens: usage.inputTokens + stepUsage.inputTokens,
        outputTokens: usage.outputTokens + stepUsage.outputTokens,
      };
      await this.trace.recordLlm({
        degraded,
        endedAt: new Date(),
        model: resolved.info.key,
        parentId: input.runId,
        runId: input.runId,
        startedAt: stepStartedAt,
        step,
        usage: stepUsage,
      });

      // 工具入参先推给前端，模型下一步才知道要跑哪个工具
      for (const call of message.tool_calls ?? []) {
        ui.toolInput(call.id ?? '', call.name, call.args);
        if (call.id) {
          toolStarts.set(call.id, {
            input: call.args,
            name: call.name,
            startedAt: new Date(),
          });
        }
      }
      return { messages: [message] };
    };

    const toolsNode = new ToolNode(toolList);

    const graph = new StateGraph(MessagesAnnotation)
      .addNode('agent', agentNode)
      .addNode('tools', toolsNode)
      .addEdge(START, 'agent')
      .addConditionalEdges(
        'agent',
        (state: typeof MessagesAnnotation.State) => {
          const last = state.messages.at(-1);
          const calls =
            last && isAIMessage(last) ? (last.tool_calls ?? []) : [];
          return calls.length > 0 && step < maxSteps ? 'tools' : END;
        },
        ['tools', END],
      )
      .addEdge('tools', 'agent')
      .compile();

    const initialMessages: BaseMessage[] = [
      new SystemMessage(context.system),
      ...context.messages.map((turn) =>
        turn.role === 'user'
          ? new HumanMessage(turn.text)
          : new AIMessage(turn.text),
      ),
    ];

    let status: RuntimeResult['status'] = 'succeeded';
    let errorCode: null | string = null;

    try {
      const stream = await graph.stream(
        { messages: initialMessages },
        {
          recursionLimit: maxSteps * 2 + 2,
          signal: abortSignal,
          streamMode: 'updates',
        },
      );
      for await (const update of stream) {
        const toolsUpdate = (update as Record<string, { messages?: unknown[] }>)
          .tools;
        if (!toolsUpdate?.messages) continue;
        for (const item of toolsUpdate.messages) {
          if (!isToolMessage(item)) continue;
          await this.recordToolRun(item, toolStarts, ui, input.runId);
        }
      }
    } catch (error) {
      if (input.signal.aborted || abortSignal.aborted) {
        status = 'stopped';
      } else {
        const mapped = mapError(error);
        errorCode = mapped.code;
        degraded = degraded || mapped.degraded;
        status = 'failed';
        this.logger.warn(`run ${input.runId} 失败：${mapped.detail}`);
        // 模型直接抛错时 llm span 可能没写成，这里补一条 failed；
        // payload 只带错误码与脱敏摘要，不放堆栈/请求体/凭据
        await this.trace.recordSpan({
          endedAt: new Date(),
          name: 'llm',
          parentId: input.runId,
          payload: {
            degraded: degraded || mapped.degraded,
            errorCode: mapped.code,
            message: sanitizeErrorDetail(error),
            model: resolved.info.key,
            step,
          },
          runId: input.runId,
          startedAt,
          status: 'failed',
          type: 'llm',
        });
        ui.error(mapped.code, mapped.message);
      }
    }

    const message = ui.message();
    const text = textOfMessage(message);
    const cost = this.costOf(resolved.info, usage);
    const metadata: AgentMessageMetadata = {
      agentKey: input.definition.key,
      agentVersion: input.definition.version,
      degraded,
      sessionId: input.sessionId,
      traceId: input.runId,
    };
    if (status === 'succeeded') {
      metadata.usage = {
        cachedInputTokens: usage.cachedInputTokens ?? 0,
        cost,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      };
    }
    ui.finish(status === 'failed' ? 'error' : 'stop', metadata);

    const provenance = verifyNumericProvenance(text, numbers);
    if (!provenance.ok) {
      degraded = true;
      degradeReason = `未溯源的数值：${provenance.unknown.slice(0, 5).join('、')}`;
      input.writer.write({
        data: {
          label: '部分数值未能与查询结果核对，请以图表和表格为准',
          stage: 'degrade',
        },
        transient: true,
        type: 'data-stage',
      });
    }

    await this.trace.recordSpan({
      endedAt: new Date(),
      name: `agent:${input.definition.key}`,
      parentId: input.runId,
      payload: {
        degraded,
        degradeReason,
        estimatedTokens: context.estimatedTokens,
        maxSteps,
        steps: step,
        trim: context.trim,
        unsourcedNumbers: provenance.unknown,
      },
      runId: input.runId,
      startedAt,
      status: 'succeeded',
      type: 'agent',
    });

    return {
      cost,
      degraded,
      degradeReason,
      errorCode,
      message,
      modelKey: resolved.info.key,
      status,
      text,
      unsourcedNumbers: provenance.unknown,
      usage,
    };
  }

  /**
   * 按模型单价折算成本。
   *
   * @param info 模型配置
   * @param usage 用量
   */
  private costOf(
    info: { priceCachedIn: number; priceIn: number; priceOut: number },
    usage: TokenUsage,
  ): number {
    const priceIn = Number(info.priceIn ?? 0);
    const priceOut = Number(info.priceOut ?? 0);
    // 没单独配缓存价时按普通输入价折算，避免把缓存命中算成免费
    const priceCachedIn = Number(info.priceCachedIn ?? 0) || priceIn;
    const cachedInputTokens = Math.min(
      usage.cachedInputTokens ?? 0,
      usage.inputTokens,
    );
    const uncachedInputTokens = Math.max(
      usage.inputTokens - cachedInputTokens,
      0,
    );
    return Number(
      (
        (uncachedInputTokens * priceIn +
          cachedInputTokens * priceCachedIn +
          usage.outputTokens * priceOut) /
        1e6
      ).toFixed(6),
    );
  }

  /**
   * 记录一次工具执行：推结果给前端，并写 tool span。
   *
   * @param message 工具消息
   * @param toolStarts 工具调用起点
   * @param ui UI 胶水层
   * @param runId run ID
   */
  private async recordToolRun(
    message: ToolMessage,
    toolStarts: Map<string, { input: unknown; name: string; startedAt: Date }>,
    ui: AgentUiStream,
    runId: string,
  ): Promise<void> {
    const callId = message.tool_call_id;
    const start = callId ? toolStarts.get(callId) : undefined;
    const failed = message.status === 'error';
    const raw = parseToolContent(message.content);
    if (callId) {
      if (failed) {
        ui.toolError(callId, textOf(message.content).slice(0, 500));
      } else {
        ui.toolOutput(callId, raw);
      }
    }
    const endedAt = new Date();
    await this.trace.recordSpan({
      endedAt,
      name: `tool:${start?.name ?? message.name ?? 'unknown'}`,
      parentId: runId,
      payload: {
        input: start?.input ?? null,
        output: summarizeToolOutput(raw),
      },
      runId,
      startedAt: start?.startedAt ?? endedAt,
      status: failed ? 'failed' : 'succeeded',
      type: 'tool',
    });
  }
}

/**
 * 把模型增量拼成标准 AI 消息。
 *
 * @param chunk 累积后的增量
 * @param step 第几步
 */
function toAiMessage(
  chunk: AIMessageChunk | undefined,
  step: number,
): AIMessage {
  const toolCalls = (chunk?.tool_calls ?? []).map((call, index) => ({
    ...call,
    id: call.id ?? `call_${step}_${index}`,
  }));
  return new AIMessage({
    content: chunk?.content ?? '',
    tool_calls: toolCalls,
    usage_metadata: chunk?.usage_metadata,
  });
}

/**
 * 从消息里取纯文本。
 *
 * @param content 消息内容
 */
function textOf(content: MessageContent): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && 'text' in part) {
        return typeof part.text === 'string' ? part.text : '';
      }
      return '';
    })
    .join('');
}

/**
 * 落库消息只拼文本部分。
 *
 * @param message UI 消息
 */
function textOfMessage(message: AgentUIMessage): string {
  return message.parts
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('');
}

/**
 * 读一次模型调用的用量。
 *
 * @param chunk 累积后的增量
 */
function usageOf(chunk: AIMessageChunk | undefined): TokenUsage {
  const meta = chunk?.usage_metadata;
  const cached = meta?.input_token_details?.cache_read;
  return {
    cachedInputTokens: Number(cached ?? 0) || 0,
    inputTokens: Number(meta?.input_tokens ?? 0) || 0,
    outputTokens: Number(meta?.output_tokens ?? 0) || 0,
  };
}

/**
 * 工具结果是 JSON 文本时还原成对象，方便前端渲染与 trace 摘要。
 *
 * @param content 工具消息内容
 */
function parseToolContent(content: MessageContent): unknown {
  if (typeof content !== 'string') return content;
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

/**
 * 错误摘要脱敏：只留一行截断文案，剥掉 URL 里的用户名密码；不放堆栈、请求体。
 *
 * @param error 原始异常
 */
function sanitizeErrorDetail(error: unknown): string {
  const raw =
    error instanceof Error ? error.message.split('\n')[0] : String(error);
  return raw
    .replaceAll(/[a-z][a-z0-9+.-]*:\/\/[^/\s@]*@/gi, '***@')
    .slice(0, 300);
}

/**
 * 工具输出只留摘要，避免大结果撑爆 span。
 *
 * @param output 工具返回值
 */
function summarizeToolOutput(output: unknown): unknown {
  try {
    const text = JSON.stringify(output);
    if (!text) return null;
    return text.length > 600 ? `${text.slice(0, 600)}…` : JSON.parse(text);
  } catch {
    return String(output).slice(0, 300);
  }
}
