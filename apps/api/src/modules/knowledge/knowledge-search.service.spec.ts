import { mergeKnowledgeHits } from './knowledge-search.service';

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
});
