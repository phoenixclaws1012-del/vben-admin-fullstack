import { chunkText, estimateTokens } from './knowledge-chunking.service';

describe('knowledgeChunking', () => {
  it('空文本返回空数组', () => {
    expect(chunkText('')).toEqual([]);
    expect(chunkText('   \n\n  ')).toEqual([]);
  });

  it('短文本保留为单块', () => {
    const chunks = chunkText('第一段内容。\n\n第二段内容。');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.seq).toBe(1);
    expect(chunks[0]?.content).toContain('第一段内容');
    expect(chunks[0]?.tokenCount).toBeGreaterThan(0);
  });

  it('markdown 标题进入 headingPath', () => {
    const chunks = chunkText(
      '# 用户管理\n\n新增用户流程。\n\n## 表单校验\n\n手机号必填。',
      { maxTokens: 120 },
    );
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]?.headingPath).toBe('用户管理');
    expect(chunks.at(-1)?.headingPath).toContain('表单校验');
  });

  it('长文本切块顺序连续且不重复尾部', () => {
    const paragraph = '用户新增需要填写姓名、手机号和部门。'.repeat(20);
    const text = Array.from(
      { length: 6 },
      (_, index) => `第${index + 1}节：${paragraph}`,
    ).join('\n\n');
    const chunks = chunkText(text, { maxTokens: 180, overlapTokens: 20 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((item) => item.seq)).toEqual(
      chunks.map((_, index) => index + 1),
    );
    const last = chunks.at(-1)?.content ?? '';
    const previous = chunks.at(-2)?.content ?? '';
    expect(last).not.toBe(previous);
    expect(chunks.every((item) => item.tokenCount > 0)).toBe(true);
  });

  it('中文 token 估算按字计', () => {
    expect(estimateTokens('新增用户')).toBe(4);
    expect(estimateTokens('')).toBe(0);
  });
});
