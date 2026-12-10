import {
  expandHit,
  KNOWLEDGE_MIN_VECTOR_SCORE,
  mergeKnowledgeHits,
  resolveMinVectorScore,
} from './knowledge-search.service';

const row = (chunkId: string, tokenCount = 100) => ({
  chunkId,
  content: `内容 ${chunkId}`,
  documentId: '1',
  docTitle: '制度',
  headingPath: '第一章',
  pageFrom: null,
  pageTo: null,
  seq: Number(chunkId),
  tokenCount,
});

describe('mergeKnowledgeHits', () => {
  it('同一 chunk 在向量和字面两路命中时排到最前', () => {
    const hits = mergeKnowledgeHits(
      [row('1'), row('2')],
      [row('3'), row('1')],
      3,
    );

    expect(hits.map((hit) => hit.chunkId)).toEqual(['1', '3', '2']);
    expect(hits[0]?.score).toBeGreaterThan(hits[1]?.score ?? 0);
  });

  it('去重后只返回 topK 条', () => {
    const hits = mergeKnowledgeHits(
      [row('1'), row('2'), row('3')],
      [row('2')],
      3,
    );

    expect(hits).toHaveLength(3);
    expect(new Set(hits.map((hit) => hit.chunkId)).size).toBe(3);
  });

  it('单路为空时仍能返回结果', () => {
    const hits = mergeKnowledgeHits([], [row('9')], 4);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.chunkId).toBe('9');
  });

  it('累计 token 超过 2000 时截断并停止追加', () => {
    const hits = mergeKnowledgeHits(
      [row('1', 900), row('2', 900), row('3', 900)],
      [],
      5,
    );

    expect(hits).toHaveLength(3);
    expect(
      hits.reduce((sum, hit) => sum + hit.tokenCount, 0),
    ).toBeLessThanOrEqual(2000);
    expect(hits[2]?.tokenCount).toBe(200);
  });

  it('额外一轮召回命中后分数累加，可以超过原句第二名', () => {
    // 原句：chunk1 第 1、chunk2 第 2；扩展轮：只有 chunk2 命中
    const hits = mergeKnowledgeHits([row('1'), row('2')], [], 3, [
      { lexicalRows: [], vectorRows: [row('2')] },
    ]);

    expect(hits[0]?.chunkId).toBe('2');
  });

  it('没有额外轮次时与原两路行为一致', () => {
    const one = mergeKnowledgeHits([row('1'), row('2')], [row('2')], 2);
    const two = mergeKnowledgeHits([row('1'), row('2')], [row('2')], 2, []);

    expect(two.map((hit) => hit.chunkId)).toEqual(
      one.map((hit) => hit.chunkId),
    );
    expect(two[0]?.score).toBeCloseTo(one[0]?.score ?? 0);
  });
});

describe('expandHit', () => {
  const hitOf = (chunkId: string, tokenCount = 100) => ({
    ...row(chunkId, tokenCount),
    expanded: false,
    matchedContent: `内容 ${chunkId}`,
    score: 0.03,
  });
  const siblings = ['1', '2', '3', '4'].map((id) => ({
    chunkId: id,
    content: `内容 ${id}`,
    seq: Number(id),
    tokenCount: 100,
  }));

  it('命中块在中部时向前后各带一块，按 seq 拼接', () => {
    const hit = expandHit(hitOf('2'), siblings, 700);

    expect(hit.expanded).toBe(true);
    expect(hit.content).toBe('内容 1\n\n内容 2\n\n内容 3\n\n内容 4');
    expect(hit.matchedContent).toBe('内容 2');
    expect(hit.tokenCount).toBe(400);
  });

  it('预算不足时只带命中块，标记为未扩展', () => {
    const hit = expandHit(hitOf('2'), siblings, 100);

    expect(hit.expanded).toBe(false);
    expect(hit.content).toBe('内容 2');
  });

  it('命中块不在该章节时原样返回', () => {
    const hit = expandHit(hitOf('9'), siblings, 700);

    expect(hit.expanded).toBe(false);
    expect(hit.content).toBe('内容 9');
  });
});

describe('resolveMinVectorScore', () => {
  const original = process.env.KNOWLEDGE_MIN_VECTOR_SCORE;

  afterEach(() => {
    if (original === undefined) delete process.env.KNOWLEDGE_MIN_VECTOR_SCORE;
    else process.env.KNOWLEDGE_MIN_VECTOR_SCORE = original;
  });

  it('未配置或非法值时回退默认阈值', () => {
    delete process.env.KNOWLEDGE_MIN_VECTOR_SCORE;
    expect(resolveMinVectorScore()).toBe(KNOWLEDGE_MIN_VECTOR_SCORE);
    process.env.KNOWLEDGE_MIN_VECTOR_SCORE = 'abc';
    expect(resolveMinVectorScore()).toBe(KNOWLEDGE_MIN_VECTOR_SCORE);
    process.env.KNOWLEDGE_MIN_VECTOR_SCORE = '1.4';
    expect(resolveMinVectorScore()).toBe(KNOWLEDGE_MIN_VECTOR_SCORE);
  });

  it('合法值覆盖默认阈值', () => {
    process.env.KNOWLEDGE_MIN_VECTOR_SCORE = '0.5';
    expect(resolveMinVectorScore()).toBe(0.5);
  });
});
