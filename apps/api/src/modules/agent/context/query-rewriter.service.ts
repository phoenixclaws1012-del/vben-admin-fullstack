import type { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import type { ResolvedModel } from '../runtime/model-factory';
import type { AgentSessionState } from '../session/session-key';
import type { ContextTurn } from './context-builder';

import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AgentModelFactory } from '../runtime/model-factory';

/** 查询改写超时，超时直接沿用原文 */
const REWRITE_TIMEOUT_MS = 1000;
/** 改写结果最大长度，防止模型扩写成一段话 */
const REWRITE_MAX_CHARS = 200;

/** 改写入参 */
export interface RewriteInput {
  /** 当前问题 */
  question: string;
  /** 会话已确认槽位 */
  state: AgentSessionState;
  /** 滚动摘要 */
  summary?: null | string;
  /** 当前问题之前的历史，按时间正序 */
  history: ContextTurn[];
  /** 当前 Agent 定义，用来兜底选模型 */
  definition: AgentDefinitionEntity;
}

/** 改写结果 */
export interface RewriteResult {
  /** 实际送进 runtime 的问题 */
  question: string;
  /** 是否被改写 */
  changed: boolean;
  /** 跳过或失败原因，只进 trace */
  reason: null | string;
  /** 实际使用的模型 key */
  modelKey: null | string;
}

/**
 * 查询改写。
 *
 * 多轮追问里把「那上个月呢」补成「上个月新增用户数」。
 * 优先用 `AGENT_ROUTER_MODEL`，没配置或不可用时退回当前 Agent 主模型；
 * 1 秒超时、空结果或非法输出都沿用原文，不阻塞主流程。
 */
@Injectable()
export class AgentQueryRewriterService {
  private readonly logger = new Logger(AgentQueryRewriterService.name);

  constructor(
    private readonly models: AgentModelFactory,
    private readonly config: ConfigService,
  ) {}

  /**
   * 改写当前问题。
   *
   * @param input 当前问题与会话上下文
   */
  async rewrite(input: RewriteInput): Promise<RewriteResult> {
    const original = input.question.trim();
    if (!original) {
      return {
        changed: false,
        modelKey: null,
        question: input.question,
        reason: 'empty',
      };
    }
    const hasContext =
      input.history.length > 0 ||
      Boolean(input.summary) ||
      Object.keys(input.state.facts ?? {}).length > 0;
    if (!hasContext) {
      return {
        changed: false,
        modelKey: null,
        question: original,
        reason: 'no-context',
      };
    }

    const startedAt = Date.now();
    try {
      const resolved = await this.resolveModel(input.definition);
      if (!resolved) {
        return {
          changed: false,
          modelKey: null,
          question: original,
          reason: 'no-model',
        };
      }
      const history = input.history
        .slice(-4)
        .map(
          (turn) =>
            `${turn.role === 'user' ? '用户' : '助手'}：${turn.text.slice(0, 300)}`,
        )
        .join('\n');
      const facts = JSON.stringify(input.state.facts ?? {}).slice(0, 1200);
      const summary = (input.summary ?? '').slice(0, 800);
      const lastConclusion = (input.state.lastConclusion ?? '').slice(0, 400);
      const result = await resolved.model.invoke(
        [
          new SystemMessage(
            '你是查询改写器。把用户最后一句话改写成不依赖上下文的中文独立问题。只输出改写后的问题，不要解释；保留原意，补全指标、时间范围、维度等指代；不要新增事实；已经自包含就原样输出。',
          ),
          new HumanMessage(
            [
              `已确认槽位：${facts || '无'}`,
              lastConclusion ? `上一轮结论：${lastConclusion}` : '',
              summary ? `会话摘要：${summary}` : '',
              history ? `最近对话：\n${history}` : '',
              `用户最后一句话：${original}`,
            ]
              .filter(Boolean)
              .join('\n\n'),
          ),
        ],
        { signal: AbortSignal.timeout(REWRITE_TIMEOUT_MS) },
      );
      const rewritten = sanitizeRewrite(textOfMessageContent(result.content));
      if (!rewritten || rewritten === original) {
        return {
          changed: false,
          modelKey: resolved.key,
          question: original,
          reason: rewritten ? 'unchanged' : 'invalid-output',
        };
      }
      this.logger.debug(
        `查询改写 ${Date.now() - startedAt}ms：${original} -> ${rewritten}`,
      );
      return {
        changed: true,
        modelKey: resolved.key,
        question: rewritten,
        reason: null,
      };
    } catch (error) {
      this.logger.warn(`查询改写失败，沿用原文：${String(error)}`);
      return {
        changed: false,
        modelKey: null,
        question: original,
        reason: 'error',
      };
    }
  }

  /**
   * 选改写模型：优先路由小模型，再退回当前 Agent 主模型。
   *
   * @param definition 当前 Agent
   */
  private async resolveModel(
    definition: AgentDefinitionEntity,
  ): Promise<null | { key: string; model: ResolvedModel['model'] }> {
    const routerKey = String(
      this.config.get('AGENT_ROUTER_MODEL', 'standard-chat'),
    ).trim();
    if (routerKey) {
      try {
        const resolved = await this.models.resolve(routerKey, null, {
          temperature: 0,
        });
        return { key: routerKey, model: resolved.model };
      } catch {
        this.logger.debug(
          `改写模型 ${routerKey} 不可用，退回 ${definition.model}`,
        );
      }
    }
    try {
      const resolved = await this.models.resolve(definition.model, null, {
        temperature: 0,
      });
      return { key: definition.model, model: resolved.model };
    } catch (error) {
      this.logger.warn(`没有可用的改写模型：${String(error)}`);
      return null;
    }
  }
}

/**
 * 清洗模型输出：去掉前缀、引号和多余空行，最多保留一行。
 *
 * @param raw 模型原始输出
 */
export function sanitizeRewrite(raw: string): null | string {
  const firstLine = String(raw ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return null;
  const text = firstLine
    .replace(/^(?:改写后|改写|问题|回答)\s*[:：]\s*/u, '')
    .trim()
    .replaceAll(/^["'“”`]+|["'“”`]+$/gu, '')
    .trim();
  if (!text || text.length > REWRITE_MAX_CHARS) return null;
  if (/^(?:无法|不能|抱歉|作为)/u.test(text)) return null;
  return text;
}

/**
 * 取消息正文，数组形态时只拼文本块。
 *
 * @param content 消息内容
 */
function textOfMessageContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && 'text' in part) {
        const text = (part as { text?: unknown }).text;
        return typeof text === 'string' ? text : '';
      }
      return '';
    })
    .join('');
}
