import type {
  AgentArtifact,
  AgentDataParts,
  AgentMessageMetadata,
} from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { ToolRunContext } from '../../agent-tools/tool-context';
import type { ResolvedDataScope } from '../../data-scope/data-scope.service';
import type { ContextTurn } from '../context/context-builder';
import type { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import type { AgentSessionState } from '../session/session-key';
import type { TokenUsage } from '../trace/trace.service';

import { Injectable, Logger } from '@nestjs/common';
import { stepCountIs, streamText, UIMessage, UIMessageStreamWriter } from 'ai';

import { ToolRegistryService } from '../../agent-tools/tool-registry.service';
import { AgentArtifactService } from '../artifact/artifact.service';
import { AgentStreamHub } from '../chat/stream-hub';
import { buildContext } from '../context/context-builder';
import { AgentTraceService } from '../trace/trace.service';
import { mapError } from './error-mapper';
import { AgentModelFactory } from './model-factory';
import { toNumbers, verifyNumericProvenance } from './numeric-provenance';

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
 * 一次 run 内负责 tool loop、步数与超时限制、降级、数值溯源，
 * 并把 llm / tool span 写进 trace。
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
      (reason) => {
        degraded = true;
        degradeReason = reason;
      },
    );

    const toolContext: ToolRunContext = {
      budget: {
        maxSteps: input.definition.maxSteps,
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

    toolContext.emitStage('正在理解问题');

    const abortSignal = AbortSignal.any([
      input.signal,
      AbortSignal.timeout(effectiveTimeoutMs),
    ]);

    const result = streamText({
      abortSignal,
      maxRetries: 1,
      messages: context.messages,
      model: resolved.model,
      onStepEnd: async (event) => {
        step += 1;
        const stepUsage = event.usage ?? {};
        const stepCached = stepUsage.inputTokenDetails?.cacheReadTokens ?? 0;
        usage = {
          cachedInputTokens: (usage.cachedInputTokens ?? 0) + stepCached,
          inputTokens: usage.inputTokens + (stepUsage.inputTokens ?? 0),
          outputTokens: usage.outputTokens + (stepUsage.outputTokens ?? 0),
        };
        await this.trace.recordLlm({
          degraded,
          endedAt: new Date(),
          model: resolved.info.key,
          parentId: input.runId,
          runId: input.runId,
          startedAt,
          step,
          usage: {
            cachedInputTokens: stepCached,
            inputTokens: stepUsage.inputTokens ?? 0,
            outputTokens: stepUsage.outputTokens ?? 0,
          },
        });
      },
      onToolExecutionEnd: async (event) => {
        const endedAt = new Date();
        const failed = event.toolOutput.type === 'tool-error';
        const output = failed
          ? event.toolOutput.error
          : event.toolOutput.output;
        await this.trace.recordSpan({
          endedAt,
          name: `tool:${event.toolCall.toolName}`,
          parentId: input.runId,
          payload: {
            input: event.toolCall.input,
            output: summarizeToolOutput(output),
          },
          runId: input.runId,
          startedAt: new Date(endedAt.getTime() - event.toolExecutionMs),
          status: failed ? 'failed' : 'succeeded',
          type: 'tool',
        });
      },
      stopWhen: stepCountIs(Math.max(1, input.definition.maxSteps)),
      system: context.system,
      tools,
    });

    let message: AgentUIMessage | null = null;
    let status: RuntimeResult['status'] = 'succeeded';
    let errorCode: null | string = null;
    let text: string;

    try {
      const stream = result.toUIMessageStream<AgentUIMessage>({
        generateMessageId: () => input.messageId,
        messageMetadata: ({ part }) => {
          const metadata: AgentMessageMetadata = {
            agentKey: input.definition.key,
            agentVersion: input.definition.version,
            degraded,
            sessionId: input.sessionId,
            traceId: input.runId,
          };
          if (part.type === 'finish') {
            metadata.usage = {
              cachedInputTokens: usage.cachedInputTokens ?? 0,
              cost: this.costOf(resolved.info, usage),
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
            };
          }
          return metadata;
        },
        onEnd: ({ responseMessage }) => {
          message = responseMessage;
        },
        originalMessages: input.originalMessages,
      });

      const reader = stream.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await this.hub.publish(input.runId, value);
        input.writer.write(value);
      }

      text = await result.text;
      const finalUsage = await result.usage;
      usage = {
        cachedInputTokens:
          usage.cachedInputTokens ||
          (finalUsage.inputTokenDetails?.cacheReadTokens ?? 0),
        inputTokens: usage.inputTokens || (finalUsage.inputTokens ?? 0),
        outputTokens: usage.outputTokens || (finalUsage.outputTokens ?? 0),
      };
    } catch (error) {
      if (input.signal.aborted) {
        status = 'stopped';
        input.writer.write({
          finishReason: 'stop',
          messageMetadata: {
            agentKey: input.definition.key,
            agentVersion: input.definition.version,
            degraded,
            sessionId: input.sessionId,
            traceId: input.runId,
          },
          type: 'finish',
        });
      } else {
        const mapped = mapError(error);
        errorCode = mapped.code;
        degraded = degraded || mapped.degraded;
        status = 'failed';
        this.logger.warn(`run ${input.runId} 失败：${mapped.detail}`);
        // 模型直接抛错时 onStepEnd 还没来得及写 llm span，这里补一条 failed；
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
        this.emitError(input.writer, mapped.code, mapped.message);
        input.writer.write({
          finishReason: 'error',
          messageMetadata: {
            agentKey: input.definition.key,
            agentVersion: input.definition.version,
            degraded,
            sessionId: input.sessionId,
            traceId: input.runId,
          },
          type: 'finish',
        });
      }
      text = await Promise.resolve(result.text).catch(() => '');
    }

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
        maxSteps: input.definition.maxSteps,
        steps: step,
        trim: context.trim,
        unsourcedNumbers: provenance.unknown,
      },
      runId: input.runId,
      startedAt,
      status: 'succeeded',
      type: 'agent',
    });

    const cost = this.costOf(resolved.info, usage);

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
   * 写对外错误：data part 给业务态，error chunk 让 useChat 进入 error。
   *
   * @param writer 写入器
   * @param code 错误码
   * @param message 文案
   */
  private emitError(
    writer: UIMessageStreamWriter<AgentUIMessage>,
    code: 'NO_DATA' | 'PERMISSION_DENIED' | 'UNAVAILABLE',
    message: string,
  ): void {
    writer.write({
      data: { code, message },
      type: 'data-error',
    });
    writer.write({ errorText: message, type: 'error' });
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
