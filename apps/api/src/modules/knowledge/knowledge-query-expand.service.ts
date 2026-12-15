import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AgentModelResolverService } from '../agent/model/model-resolver.service';

/** 扩展超时，超时按不扩展处理，不阻塞本次检索 */
const EXPAND_TIMEOUT_MS = 2500;
/** 太短的问题（如「简历」）本来就能命中，扩展只会添乱又白等一次模型 */
const EXPAND_MIN_CHARS = 8;
/** 扩展结果最大长度 */
const EXPAND_MAX_CHARS = 60;

/**
 * 检索查询扩展。
 *
 * 解决「问法和原文用词不一致」的口语提问：
 * 「供应商延期交付要赔多少」原文写的是「违约金」，
 * 原句的 trigram 一个都碰不上，扩展成「延期交付 违约金 赔偿标准」就能命中。
 *
 * 只做同义替换，不补事实：模型没见过的城市名、金额、人名一律不许出现，
 * 否则等于拿模型的猜测去检索，会把不存在的答案当真。
 * 任何失败（无模型、超时、输出不合法）都退化成「不扩展」。
 */
@Injectable()
export class KnowledgeQueryExpandService {
  private readonly logger = new Logger(KnowledgeQueryExpandService.name);

  constructor(
    private readonly resolver: AgentModelResolverService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 生成一个额外的检索词。
   *
   * @param question 原始问题
   * @returns 扩展后的检索词，不需要扩展时返回空数组
   */
  async expand(question: string): Promise<string[]> {
    // 默认关闭：实测 GLM 出结果要 2.5s，会把检索延迟从 200ms 拖到 2.7s，
    // 且对「延期交付要赔多少」没有纠正效果（采购制度的交付延期条款两轮都更靠前）。
    // 目前仅作为实验开关，换到响应 <300ms 的小模型后再评估。
    if (String(this.config.get('AGENT_KNOWLEDGE_EXPAND', 'false')) !== 'true') {
      return [];
    }
    const original = question.trim();
    if (countChars(original) < EXPAND_MIN_CHARS) return [];

    try {
      const endpoint = await this.resolver.resolveChatEndpoint();
      if (!endpoint) return [];
      const model = new ChatOpenAI({
        apiKey: endpoint.apiKey,
        configuration: {
          baseURL: endpoint.baseUrl.replace(/\/+$/, ''),
          maxRetries: endpoint.maxRetries,
        },
        maxTokens: 48,
        model: endpoint.modelId,
        temperature: 0,
        timeout: EXPAND_TIMEOUT_MS,
      });
      const result = await model.invoke(
        [
          new SystemMessage(
            '你是检索查询改写器。把用户问题改写成一句更适合知识库关键词检索的查询：' +
              '把口语说法换成文档里的书面说法（例如「赔多少」→「违约金 赔偿标准」），' +
              '保留原意，不新增原文没有的事实、数字、专有名词、地名。' +
              '只输出改写结果，不超过 40 字，不要解释，不要标点结尾。',
          ),
          new HumanMessage(original),
        ],
        { signal: AbortSignal.timeout(EXPAND_TIMEOUT_MS) },
      );
      const variant = sanitizeExpand(textOfContent(result.content), original);
      if (!variant) return [];
      this.logger.debug(`查询扩展：${original} -> ${variant}`);
      return [variant];
    } catch (error) {
      this.logger.debug(
        `查询扩展跳过：${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }
}

/**
 * 清洗模型输出：只保留第一行，去掉前缀和引号，和原句等价的丢弃。
 *
 * @param raw 模型原始输出
 * @param original 原始问题
 */
export function sanitizeExpand(raw: string, original: string): null | string {
  const firstLine = String(raw ?? '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return null;
  const text = firstLine
    .replace(/^(?:改写后|改写|查询|检索词)\s*[:：]\s*/u, '')
    .replaceAll(/^["'“”`]+|["'“”`]+$/gu, '')
    .trim()
    .slice(0, EXPAND_MAX_CHARS)
    .trim();
  if (!text) return null;
  // 只换了标点不算扩展，白跑一次模型
  if (countChars(text) && normalize(text) === normalize(original)) return null;
  return text;
}

/**
 * 去掉空白和标点后计数，中文按字算。
 *
 * @param value 文本
 */
function countChars(value: string): number {
  return normalize(value).length;
}

/**
 * 统一标点与空白，用来判断「是否真的改过」。
 *
 * @param value 文本
 */
function normalize(value: string): string {
  return value.replaceAll(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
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
