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

describe('无 Markdown 标记的小标题', () => {
  it('前后空行的短行作为小标题进 headingPath', () => {
    const chunks = chunkText(
      [
        '张三',
        '',
        '男 25 岁 现居厦门',
        '',
        '工作经历',
        '',
        '厦门某科技有限公司 前端开发工程师 2024.06 至今',
        '',
        '专业技能',
        '',
        'Vue3、TypeScript、Vite',
      ].join('\n'),
      { maxTokens: 200, overlapTokens: 0 },
    );

    const paths = chunks.map((chunk) => chunk.headingPath);
    expect(paths).toContain('工作经历');
    expect(paths).toContain('专业技能');
  });

  it('列表项、编号条款与长句不会被当成标题', () => {
    const chunks = chunkText(
      [
        '说明',
        '',
        '· 这是一个列表项不应当标题',
        '',
        '1. 编号条款也不应当标题',
        '',
        '这一行是一句完整的说明，长度也超过了二十个字符的判定上限。',
      ].join('\n'),
      { maxTokens: 200, overlapTokens: 0 },
    );

    expect(
      chunks.every(
        (chunk) => chunk.headingPath !== '· 这是一个列表项不应当标题',
      ),
    ).toBe(true);
    expect(
      chunks.every((chunk) => chunk.headingPath !== '1. 编号条款也不应当标题'),
    ).toBe(true);
  });

  it('已有 H1 时小标题挂在它下面', () => {
    const chunks = chunkText(
      ['# 员工手册', '', '工作经历', '', '正文内容一段。'].join('\n'),
      { maxTokens: 200, overlapTokens: 0 },
    );

    expect(chunks[0]?.headingPath).toBe('员工手册 > 工作经历');
  });
});

describe('重叠按整句取', () => {
  it('多句段落只带回最后一句，不整段搬', () => {
    const a1 = '第一句讲的是审批流程，出差前必须在系统里提交申请单才行。';
    const a2 = '第二句讲的是审批上限，单笔超过五千元需要财务负责人复核签字。';
    const b1 = '第三句讲的是报销时限，费用发生后七个工作日内必须提交报销单哦。';
    const b2 = '第四句讲的是逾期后果，超过三十天的视为自动放弃不再受理申请。';
    const c1 =
      '第五段讲住宿标准，一线城市每晚上限六百元，其他城市三百五十元整。';

    const chunks = chunkText([a1, a2, '', b1, b2, '', c1].join('\n'), {
      maxTokens: 120,
      overlapTokens: 40,
    });

    expect(chunks.length).toBeGreaterThan(1);
    const second = chunks[1]?.content ?? '';
    expect(second).toContain(b2);
    expect(second).not.toContain(b1);
    expect(second).not.toContain(a2);
  });
});
