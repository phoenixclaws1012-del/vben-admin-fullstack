import type { AgentDefinitionEntity } from '../entities/agent-definition.entity';

import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Injectable, Logger } from '@nestjs/common';

import { AgentModelFactory } from '../runtime/model-factory';

/** 路由结果 */
export interface RouteResult {
  /** 命中定义 */
  agent: AgentDefinitionEntity;
  /** 命中方式 */
  matchedBy: 'fallback' | 'llm' | 'rule';
  /** 是否降级（规则/小模型都没给出可靠结果） */
  degraded: boolean;
  /** 规则得分，便于排查 */
  score: number;
}

/** 小模型路由超时 */
const LLM_ROUTE_TIMEOUT_MS = 1200;

/**
 * 路由：先规则，后小模型。
 *
 * 规则按定义上的 `routing_keywords` 打分，唯一最高分直接命中；
 * 无命中或并列时才让小模型在候选里选，超时/输出非法则退回规则第一名。
 * 这里不认识任何具体 Agent，只认配置。
 */
@Injectable()
export class AgentRouterService {
  private readonly logger = new Logger(AgentRouterService.name);

  constructor(private readonly models: AgentModelFactory) {}

  /**
   * 选一个 Agent。
   *
   * @param input 问题、候选与路由模型 key
   */
  async route(input: {
    agents: AgentDefinitionEntity[];
    modelKey: string;
    question: string;
  }): Promise<RouteResult> {
    if (input.agents.length === 0) throw new Error('没有可用的 Agent');
    const scored = input.agents
      .map((agent) => ({
        agent,
        score: scoreByKeywords(agent, input.question),
      }))
      .toSorted((a, b) => b.score - a.score);

    const top = scored[0];
    const second = scored[1];
    if (!top) throw new Error('没有可用的 Agent');
    if (top.score > 0 && (!second || second.score < top.score)) {
      return {
        agent: top.agent,
        degraded: false,
        matchedBy: 'rule',
        score: top.score,
      };
    }

    const candidates = (
      top.score > 0 ? scored.filter((item) => item.score === top.score) : scored
    ).slice(0, 5);
    const only = candidates[0];
    if (candidates.length === 1 && only) {
      return {
        agent: only.agent,
        degraded: false,
        matchedBy: 'rule',
        score: only.score,
      };
    }

    const picked = await this.askModel(
      input.question,
      candidates,
      input.modelKey,
    );
    if (picked) {
      return { agent: picked, degraded: false, matchedBy: 'llm', score: 0 };
    }
    return {
      agent: top.agent,
      degraded: true,
      matchedBy: 'fallback',
      score: top.score,
    };
  }

  /**
   * 让小模型在候选里选，失败返回 null。
   *
   * @param question 问题
   * @param candidates 候选
   * @param modelKey 路由模型
   */
  private async askModel(
    question: string,
    candidates: { agent: AgentDefinitionEntity; score: number }[],
    modelKey: string,
  ): Promise<AgentDefinitionEntity | null> {
    try {
      const resolved = await this.models.resolve(modelKey, null, {
        temperature: 0,
      });
      const catalog = candidates
        .map((item) => `- ${item.agent.key}：${item.agent.description}`)
        .join('\n');
      const result = await resolved.model.invoke(
        [
          new SystemMessage('你是意图路由器，只能从候选里挑一个 key。'),
          new HumanMessage(
            `问题：${question}\n\n候选：\n${catalog}\n\n只输出最匹配的 key，不要解释。`,
          ),
        ],
        { signal: AbortSignal.timeout(LLM_ROUTE_TIMEOUT_MS) },
      );
      const key = textOfContent(result.content)
        .trim()
        .replaceAll(/[`"'\s]/g, '');
      return candidates.find((item) => item.agent.key === key)?.agent ?? null;
    } catch (error) {
      this.logger.warn(`小模型路由失败，退回规则：${String(error)}`);
      return null;
    }
  }
}

/**
 * 关键词打分：命中一个关键词加 1 分。
 *
 * @param agent 定义
 * @param question 问题
 */
function scoreByKeywords(
  agent: AgentDefinitionEntity,
  question: string,
): number {
  const text = String(question ?? '').toLowerCase();
  let score = 0;
  for (const keyword of agent.routingKeywords ?? []) {
    const word = String(keyword ?? '')
      .trim()
      .toLowerCase();
    if (word && text.includes(word)) score += 1;
  }
  return score;
}

/**
 * 取消息正文，数组形态时只拼文本块。
 *
 * @param content 消息内容
 */
function textOfContent(content: unknown): string {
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
