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

it('h1 紧跟 h2 时不切出纯标题块', () => {
  const chunks = chunkText(
    '# 服务器运维手册\n\n## 发布窗口\n\n生产环境发布窗口为工作日 20:00 至 23:00。\n\n## 备份策略\n\n数据库每日 02:00 全量备份。',
    { maxTokens: 200 },
  );
  // 不应出现只有标题、没有正文的切片
  expect(chunks.every((item) => item.content.split('\n').length > 1)).toBe(
    true,
  );
  expect(chunks[0]?.headingPath).toBe('服务器运维手册 > 发布窗口');
  expect(chunks[0]?.content).toContain('生产环境发布窗口');
});
