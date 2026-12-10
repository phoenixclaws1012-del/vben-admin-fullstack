import { generateText } from 'ai';

import {
  AgentQueryRewriterService,
  sanitizeRewrite,
} from './query-rewriter.service';

jest.mock('ai', () => ({ generateText: jest.fn() }));
jest.mock('../runtime/model-factory', () => ({
  AgentModelFactory: class {
    resolve = jest.fn();
  },
}));

describe('agentQueryRewriterService', () => {
  it('没有上下文时直接跳过，不解析模型', async () => {
    const models = { resolve: jest.fn() };
    const service = new AgentQueryRewriterService(
      models as never,
      { get: jest.fn() } as never,
    );

    const result = await service.rewrite({
      definition: { key: 'statistics', model: 'standard-chat' } as never,
      history: [],
      question: '本月新增用户有多少',
      state: { facts: {} },
      summary: null,
    });

    expect(result.changed).toBe(false);
    expect(result.reason).toBe('no-context');
    expect(models.resolve).not.toHaveBeenCalled();
  });

  it('清洗模型输出的前缀、引号和多余行', () => {
    expect(sanitizeRewrite('改写后： “上个月新增用户数”\n解释：...')).toBe(
      '上个月新增用户数',
    );
    expect(sanitizeRewrite('无法改写')).toBeNull();
    expect(sanitizeRewrite('')).toBeNull();
  });

  it('有上下文时用改写结果，写回原文不在这里处理', async () => {
    const models = {
      resolve: jest.fn(async () => ({ model: {} })),
    };
    const service = new AgentQueryRewriterService(
      models as never,
      { get: jest.fn(() => '') } as never,
    );
    (generateText as jest.Mock).mockResolvedValue({
      text: '上个月新增用户数是多少',
    });

    const result = await service.rewrite({
      definition: { key: 'statistics', model: 'standard-chat' } as never,
      history: [
        { role: 'user', text: '本月新增用户有多少' },
        { role: 'assistant', text: '本月新增用户 32 人' },
      ],
      question: '那上个月呢',
      state: { facts: { metric: 'new_users' } },
      summary: null,
    });

    expect(result.changed).toBe(true);
    expect(result.question).toBe('上个月新增用户数是多少');
    expect(result.modelKey).toBe('standard-chat');
  });
});
