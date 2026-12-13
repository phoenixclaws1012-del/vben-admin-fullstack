import type { AgentStopResult } from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { ContextTurn } from '../context/context-builder';
import type { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import type { AgentMessageEntity } from '../entities/agent-message.entity';
import type { AgentSessionEntity } from '../entities/agent-session.entity';
import type { AgentUIMessage } from '../runtime/agent-runtime.service';
import type { AgentChatDto } from './dto/agent-chat.dto';

import { randomUUID } from 'node:crypto';

import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createUIMessageStream } from 'ai';
import { Repository } from 'typeorm';

import { MetricCatalogService } from '../../agent-tools/metric/metric-catalog.service';
import { ToolRegistryService } from '../../agent-tools/tool/registry.service';
import { DataScopeService } from '../../data-scope/data-scope.service';
import { AgentArtifactService } from '../artifact/artifact.service';
import { AgentQueryRewriterService } from '../context/query-rewriter.service';
import { AgentSummarizerService } from '../context/summarizer.service';
import { estimateTokens } from '../context/token-estimate';
import {
  AgentDefinitionService,
  canSee,
} from '../definition/agent-definition.service';
import { AgentUserMemoryEntity } from '../entities/agent-user-memory.entity';
import { AgentQuotaService } from '../quota/agent-quota.service';
import { AgentRouterService } from '../router/agent-router.service';
import { AgentRuntimeService } from '../runtime/agent-runtime.service';
import { mapError } from '../runtime/error-mapper';
import { AgentModelFactory } from '../runtime/model-factory';
import { AgentSessionService } from '../session/agent-session.service';
import { AgentTraceService } from '../trace/trace.service';
import {
  AgentAttachmentMeta,
  AgentAttachmentService,
} from './agent-attachment.service';
import { AgentStreamHub } from './stream-hub';

/** 触发摘要的轮数 */
const SUMMARY_TURN_THRESHOLD = 12;
/** 触发摘要的估算 token */
const SUMMARY_TOKEN_THRESHOLD = 6000;
/** 送进上下文的历史消息条数 */
const HISTORY_MESSAGE_LIMIT = 6;

/**
 * 对话编排。
 *
 * 顺序：路由 → 会话 → 加锁 → 上下文 → runtime → 落库。
 * 会话锁保证同一会话串行，Redis 存热状态，PG 是唯一事实来源。
 */
@Injectable()
export class AgentChatService {
  private readonly logger = new Logger(AgentChatService.name);

  constructor(
    private readonly definitions: AgentDefinitionService,
    private readonly sessions: AgentSessionService,
    private readonly runtime: AgentRuntimeService,
    private readonly router: AgentRouterService,
    private readonly trace: AgentTraceService,
    private readonly hub: AgentStreamHub,
    private readonly artifacts: AgentArtifactService,
    private readonly attachments: AgentAttachmentService,
    private readonly models: AgentModelFactory,
    private readonly summarizer: AgentSummarizerService,
    private readonly rewriter: AgentQueryRewriterService,
    private readonly dataScope: DataScopeService,
    private readonly metricCatalog: MetricCatalogService,
    private readonly toolRegistry: ToolRegistryService,
    private readonly config: ConfigService,
    @InjectRepository(AgentUserMemoryEntity)
    private readonly memories: Repository<AgentUserMemoryEntity>,
    private readonly quota?: AgentQuotaService,
  ) {}

  /**
   * 读 artifact 全量数据。
   *
   * @param user 当前用户
   * @param id artifact ID
   */
  async artifact(user: AuthUser, id: string) {
    const found = await this.artifacts.load(id, user.id);
    if (!found) throw new NotFoundException('artifact 不存在或已过期');
    return found;
  }

  /**
   * 会话消息列表。
   *
   * @param user 当前用户
   * @param sessionId 会话 ID
   */
  async messages(user: AuthUser, sessionId: string) {
    await this.sessions.findOwned(sessionId, user.id);
    const rows = await this.sessions.listMessages(sessionId);
    return {
      items: await Promise.all(
        rows.map(async (row) => ({
          createTime: row.createdAt.toISOString(),
          id: row.id,
          inputTokens: row.inputTokens,
          model: row.model,
          outputTokens: row.outputTokens,
          metadata: row.runId ? { sessionId, traceId: row.runId } : undefined,
          parts: await this.replayParts(row),
          role: row.role,
        })),
      ),
      total: rows.length,
    };
  }

  /**
   * 续流：先回放已产出的 chunk，再接实时。
   *
   * @param user 当前用户
   * @param sessionId 会话 ID
   * @param runId run ID
   */
  async resume(
    user: AuthUser,
    sessionId: string,
    runId: string,
  ): Promise<ReadableStream<unknown>> {
    await this.sessions.findOwned(sessionId, user.id);
    const run = await this.trace.findRun(runId);
    if (!run || run.sessionId !== sessionId) {
      throw new NotFoundException('运行不存在');
    }
    let unsubscribe: (() => void) | null = null;
    return new ReadableStream({
      start: async (controller) => {
        const replay = await this.hub.replay(runId);
        for (const chunk of replay) controller.enqueue(chunk);
        if (!this.hub.isActive(runId)) {
          controller.close();
          return;
        }
        unsubscribe = this.hub.subscribe(runId, (chunk) => {
          if (chunk) controller.enqueue(chunk);
          else controller.close();
        });
      },
      cancel: () => {
        unsubscribe?.();
      },
    });
  }

  /**
   * 停止会话当前活跃 run。
   *
   * @param user 当前用户
   * @param sessionId 会话 ID
   * @param runId 可选，指定 run
   */
  async stop(
    user: AuthUser,
    sessionId: string,
    runId?: string,
  ): Promise<AgentStopResult> {
    await this.sessions.findOwned(sessionId, user.id);
    if (runId) {
      const run = await this.trace.findRun(runId);
      if (!run || run.sessionId !== sessionId) {
        throw new NotFoundException('运行不存在');
      }
    }
    const target = runId ?? (await this.hub.stopActive(sessionId));
    if (!target) return { runId: '', stopped: false };
    const stopped = await this.hub.stop(target);
    return { runId: target, stopped };
  }

  /**
   * 发起一次对话，返回可直出 SSE 的 UI 流。
   *
   * @param user 当前用户
   * @param dto 请求体
   * @param signal 客户端取消信号
   */
  async stream(
    user: AuthUser,
    dto: AgentChatDto,
    signal: AbortSignal,
  ): Promise<{
    agentKey: string;
    agentName: string;
    runId: string;
    sessionId: string;
    stream: ReadableStream<unknown>;
  }> {
    let question = extractQuestion(dto.messages);
    let definition: AgentDefinitionEntity;
    let session: AgentSessionEntity;
    let routeInfo: { matchedBy: string; score: number } = {
      matchedBy: 'session',
      score: 0,
    };

    // 已有会话锁定启动时的 Agent 版本，避免同一会话中途被路由到另一个 Agent。
    if (dto.sessionId) {
      session = await this.sessions.findOwned(dto.sessionId, user.id);
      const pinned = await this.definitions.resolveVersion(
        session.agentKey,
        session.agentVersion,
      );
      if (!pinned) {
        throw new NotFoundException('会话绑定的 Agent 版本不存在');
      }
      if (!canSee(pinned.permissionScope, user)) {
        throw new ForbiddenException('没有该 Agent 的访问权限');
      }
      definition = pinned;
      await this.sessions.touch(session.id);
    } else {
      const agents = await this.definitions.listVisible(user);
      const route = await this.router.route({
        agents,
        modelKey: this.config.get('AGENT_ROUTER_MODEL', 'standard-chat'),
        question,
      });
      definition = route.agent;
      routeInfo = { matchedBy: route.matchedBy, score: route.score };
      session = await this.sessions.create(user.id, definition, question);
    }
    // 配额：预占 1 次请求并预检 token / 成本预算；进入模型调用前失败需释放预占
    const releaseQuota = this.quota
      ? await this.quota.reserveRequest(user.id)
      : undefined;
    let finalized = false;
    try {
      await this.quota?.assertBudget(user.id, definition.key);
    } catch (error) {
      await releaseQuota?.();
      throw error;
    }

    const locked = await this.sessions.lock(
      session.id,
      `${user.id}:${Date.now()}`,
    );
    if (!locked) {
      await releaseQuota?.();
      throw new ServiceUnavailableException('当前会话正在处理，请稍候');
    }

    try {
      const runId = randomUUID();
      const messageId = randomUUID();
      const startedAt = new Date();
      await this.trace.startRun({
        agentKey: definition.key,
        agentVersion: definition.version,
        runId,
        sessionId: session.id,
        userId: user.id,
      });
      await this.trace.recordSpan({
        endedAt: new Date(),
        name: 'route',
        parentId: runId,
        payload: {
          matchedBy: routeInfo.matchedBy,
          question,
          score: routeInfo.score,
        },
        runId,
        startedAt,
        type: 'route',
      });

      const state = await this.sessions.loadState(session);
      const historyRows = await this.sessions.listMessages(session.id, 50);
      const history = toHistory(historyRows.slice(-HISTORY_MESSAGE_LIMIT));
      const originalQuestion = question;
      const rewriteStartedAt = new Date();
      const rewrite = await this.rewriter.rewrite({
        definition,
        history,
        question,
        state,
        summary: session.summary,
      });
      question = rewrite.question;
      await this.trace.recordSpan({
        endedAt: new Date(),
        name: 'rewrite',
        parentId: runId,
        payload: {
          changed: rewrite.changed,
          model: rewrite.modelKey,
          original: originalQuestion,
          reason: rewrite.reason,
          rewritten: question,
        },
        runId,
        startedAt: rewriteStartedAt,
        type: 'route',
      });

      const scope = await this.dataScope.resolve(user);

      const attachments = extractAttachments(dto.messages);
      const effectiveTimeoutMs = resolveRunTimeoutMs(
        definition.timeoutMs,
        attachments.length > 0,
      );
      const vision = await this.resolveVision(definition.model);
      const attachmentText = await this.attachments.buildContext(
        attachments,
        vision,
      );

      history.push({
        role: 'user',
        text: attachmentText ? `${question}\n\n${attachmentText}` : question,
      });

      // 落库保留用户原话与附件名，改写只用于本轮上下文，避免回放时改写用户输入。
      await this.sessions.appendMessage({
        parts: [
          { text: originalQuestion, type: 'text' },
          ...attachments.map((attachment) => ({
            data: attachment,
            type: 'attachment',
          })),
        ],
        role: 'user',
        runId,
        sessionId: session.id,
      });

      const memories = await this.memories.find({
        order: { createdAt: 'DESC' },
        take: 10,
        where: { userId: user.id },
      });
      const toolCatalog = await this.buildToolCatalog(
        user,
        definition.toolKeys ?? [],
      );
      const metricCatalog = await this.metricCatalog.summary();

      const controller = this.hub.begin(runId, session.id);
      const abort = mergeSignals(signal, controller.signal);

      const stream = createUIMessageStream<AgentUIMessage>({
        execute: async ({ writer }) => {
          try {
            const result = await this.runtime.run({
              definition,
              history,
              memories: memories.map((item) => ({
                key: item.key,
                value: item.value,
              })),
              messageId,
              metricCatalog,
              originalMessages: (dto.messages ??
                []) as unknown as AgentUIMessage[],
              runId,
              scope,
              sessionId: session.id,
              signal: abort,
              state,
              summary: session.summary,
              timeoutMs: effectiveTimeoutMs,
              toolCatalog,
              user,
              writer,
            });

            if (result.message) {
              const saved = await this.sessions.appendMessage({
                inputTokens: result.usage.inputTokens,
                model: result.modelKey,
                outputTokens: result.usage.outputTokens,
                parts: result.message.parts,
                role: 'assistant',
                runId,
                sessionId: session.id,
              });
              // 工具产物先挂在运行请求 ID 上，落库后迁到最终助手消息 ID
              await this.artifacts.migrateToMessage(
                session.id,
                messageId,
                saved.id,
              );
              this.logger.log(
                `run ${runId} 完成，消息 ${saved.id}，降级=${result.degraded}`,
              );
            }

            await this.sessions.saveState(session.id, {
              ...state,
              lastConclusion: result.text.slice(0, 200),
            });

            await this.trace.finishRun({
              cost: result.cost,
              degraded: result.degraded,
              errorCode: result.errorCode,
              latencyMs: Date.now() - startedAt.getTime(),
              model: result.modelKey,
              runId,
              status: result.status,
              usage: result.usage,
            });

            await this.quota?.recordUsage(
              user.id,
              definition.key,
              result.usage.inputTokens + result.usage.outputTokens,
              result.cost,
            );
            finalized = true;

            if (result.status === 'succeeded') {
              void this.maybeSummarize(session.id, definition.model);
            }
          } catch (error) {
            const mapped = mapError(error);
            this.logger.error(`run ${runId} 编排失败：${mapped.detail}`);
            if (!finalized) await releaseQuota?.();
            await this.trace.finishRun({
              cost: 0,
              degraded: mapped.degraded,
              errorCode: mapped.code,
              latencyMs: Date.now() - startedAt.getTime(),
              runId,
              status: 'failed',
            });
            throw error;
          } finally {
            await this.hub.finish(runId);
            await this.sessions.unlock(session.id);
          }
        },
        generateId: () => randomUUID(),
        onError: (error) => mapError(error).message,
        originalMessages: (dto.messages ?? []) as unknown as AgentUIMessage[],
      });

      return {
        agentKey: definition.key,
        agentName: definition.name,
        runId,
        sessionId: session.id,
        stream,
      };
    } catch (error) {
      if (!finalized) await releaseQuota?.();
      await this.sessions.unlock(session.id);
      throw error;
    }
  }

  /**
   * 工具目录文本，放进静态层。
   *
   * @param keys 白名单
   */
  private async buildToolCatalog(
    user: AuthUser,
    keys: string[],
  ): Promise<string> {
    const tools = await this.toolRegistry.describe(user, keys);
    return tools.map((tool) => `- ${tool.key}：${tool.description}`).join('\n');
  }

  /**
   * 会话消息数或 token 超阈值时，异步生成摘要。
   *
   * @param sessionId 会话 ID
   * @param modelKey 模型 key
   */
  private async maybeSummarize(
    sessionId: string,
    modelKey: string,
  ): Promise<void> {
    try {
      const count = await this.sessions.countMessages(sessionId);
      const rows = await this.sessions.listMessages(sessionId, 50);
      const turns = rows.map((row) => ({
        role: row.role === 'user' ? ('user' as const) : ('assistant' as const),
        text: textOfParts(row.parts),
      }));
      const tokens = turns.reduce(
        (sum, turn) => sum + estimateTokens(turn.text),
        0,
      );
      if (
        count <= SUMMARY_TURN_THRESHOLD &&
        tokens <= SUMMARY_TOKEN_THRESHOLD
      ) {
        return;
      }
      const summary = await this.summarizer.summarize({
        modelKey,
        previous: null,
        turns,
      });
      if (summary) {
        await this.sessions.saveSummary(
          sessionId,
          summary,
          rows.at(-1)?.id ?? null,
        );
      }
    } catch (error) {
      this.logger.warn(`摘要任务失败：${String(error)}`);
    }
  }

  /**
   * 把落库的 artifact 还原成 data-artifact parts，插到最终文本之前；
   * 历史消息没有 artifact 时原样返回 parts，不报错。
   *
   * @param row 消息实体
   */
  private async replayParts(
    row: AgentMessageEntity,
  ): Promise<Record<string, unknown>[]> {
    const parts = Array.isArray(row.parts) ? [...row.parts] : [];
    const records = await this.artifacts.listForMessage(row.id);
    if (records.length === 0) return parts;

    const artifactParts: Record<string, unknown>[] = records.map((record) => ({
      data: this.artifacts.toReplayArtifact(record),
      type: 'data-artifact',
    }));

    // 插到最后一个文本 part 之前；没有文本 part 就追加到末尾
    let insertAt = parts.length;
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      if (parts[index]?.type === 'text') {
        insertAt = index;
        break;
      }
    }
    parts.splice(insertAt, 0, ...artifactParts);
    return parts;
  }

  /**
   * 读取当前模型是否支持图片理解；模型未配置/停用按不支持处理。
   *
   * @param modelKey 模型 key
   */
  private async resolveVision(modelKey: string): Promise<boolean> {
    try {
      const info = await this.models.getInfo(modelKey);
      return Boolean(info.capabilities?.vision);
    } catch {
      return false;
    }
  }
}

/**
 * 取最后一条用户消息的文本。
 *
 * @param messages 客户端消息
 */
function extractQuestion(messages: Record<string, unknown>[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role !== 'user') continue;
    const parts = Array.isArray(message.parts) ? message.parts : [];
    const text = parts
      .filter(
        (part): part is { text: string; type: string } =>
          typeof part === 'object' &&
          part !== null &&
          (part as { type?: string }).type === 'text',
      )
      .map((part) => String(part.text ?? ''))
      .join('')
      .trim();
    if (text) return text;
  }
  throw new ServiceUnavailableException('消息内容为空');
}

/**
 * 从最后一条用户消息的 parts 里抽取附件元信息。
 *
 * @param messages 客户端消息
 */
function extractAttachments(
  messages: Record<string, unknown>[],
): AgentAttachmentMeta[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role !== 'user') continue;
    const parts = Array.isArray(message.parts) ? message.parts : [];
    const metas = parts
      .filter((part) => part && part.type === 'attachment')
      .map((part) => (part as { data: AgentAttachmentMeta }).data)
      .filter((meta): meta is AgentAttachmentMeta => Boolean(meta?.id));
    if (metas.length > 0) return metas;
  }
  return [];
}

/** 带附件的本轮运行最低超时（ms），多材料解析首 token 更慢 */
const ATTACHMENT_MIN_TIMEOUT_MS = 60_000;

/**
 * 计算本轮运行超时（ms）。
 *
 * 带附件的请求最低给 60s，避免多材料解析在短定义超时下被中途中断；
 * 纯文本请求保持定义原值，不放大超时行为。
 *
 * @param definitionTimeoutMs 定义配置的超时（ms）
 * @param hasAttachments 本轮是否携带附件
 */
export function resolveRunTimeoutMs(
  definitionTimeoutMs: number,
  hasAttachments: boolean,
): number {
  if (!hasAttachments) return definitionTimeoutMs;
  return Math.max(definitionTimeoutMs, ATTACHMENT_MIN_TIMEOUT_MS);
}

/**
 * 数据库消息转上下文轮次，只取文本。
 *
 * @param rows 消息
 */
function toHistory(
  rows: { parts: Record<string, unknown>[]; role: string }[],
): ContextTurn[] {
  const turns: ContextTurn[] = [];
  for (const row of rows) {
    if (row.role !== 'assistant' && row.role !== 'user') continue;
    const text = textOfParts(row.parts);
    if (text) turns.push({ role: row.role, text });
  }
  return turns;
}

/**
 * 从 parts 里抽文本。
 *
 * @param parts UI parts
 */
function textOfParts(parts: Record<string, unknown>[]): string {
  return (parts ?? [])
    .filter(
      (part) =>
        part &&
        part.type === 'text' &&
        typeof (part as { text?: unknown }).text === 'string',
    )
    .map((part) => String(part.text))
    .join('');
}

/**
 * 合并两个取消信号。
 *
 * @param a 信号 A
 * @param b 信号 B
 */
function mergeSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  return AbortSignal.any([a, b]);
}
