import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { AgentModelFactory } from '../runtime/model-factory';

/** 摘要输出结构，字段少而稳定，避免模型自由发挥 */
const summarySchema = z.object({
  conclusions: z.string().describe('已确认结论，200 字以内'),
  confirmedFacts: z
    .record(z.string(), z.string())
    .describe('已确认事实，key 为槽位名'),
  openItems: z.array(z.string()).describe('未解决问题'),
});

/** 摘要输入 */
export interface SummarizeInput {
  /** 已有摘要，覆盖式更新 */
  previous: null | string;
  /** 待压缩的历史，纯文本 */
  turns: { role: 'assistant' | 'user'; text: string }[];
  /** 用的模型 key */
  modelKey: string;
}

/**
 * 会话摘要。
 *
 * 超过 12 轮或估算 6k token 时触发，覆盖旧摘要；失败直接返回 null，
 * 由调用方沿用旧摘要，不阻塞主流程。
 */
@Injectable()
export class AgentSummarizerService {
  private readonly logger = new Logger(AgentSummarizerService.name);

  constructor(private readonly models: AgentModelFactory) {}

  /**
   * 生成摘要文本。
   *
   * @param input 摘要输入
   */
  async summarize(input: SummarizeInput): Promise<null | string> {
    if (input.turns.length === 0) return null;
    try {
      const resolved = await this.models.resolve(input.modelKey);
      const transcript = input.turns
        .map(
          (turn) => `${turn.role === 'user' ? '用户' : '助手'}：${turn.text}`,
        )
        .join('\n');
      const structured = resolved.model.withStructuredOutput(summarySchema, {
        name: 'conversation_summary',
      });
      const result = await structured.invoke(
        [
          new SystemMessage('你是会话摘要器，只输出结构化摘要。'),
          new HumanMessage(
            [
              input.previous
                ? `已有摘要：\n${input.previous}`
                : '没有已有摘要。',
              '请把下面的对话压缩成新摘要，保留数字、时间范围、维度与结论；不要编造。',
              transcript,
            ].join('\n\n'),
          ),
        ],
        { signal: AbortSignal.timeout(15_000) },
      );
      const { conclusions, confirmedFacts, openItems } = result;
      const facts = Object.entries(confirmedFacts)
        .map(([key, value]) => `${key}=${value}`)
        .join('；');
      return [
        `结论：${conclusions}`,
        facts ? `已确认事实：${facts}` : '',
        openItems.length > 0 ? `未解决：${openItems.join('；')}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    } catch (error) {
      this.logger.warn(`摘要失败，沿用旧摘要：${String(error)}`);
      return null;
    }
  }
}
