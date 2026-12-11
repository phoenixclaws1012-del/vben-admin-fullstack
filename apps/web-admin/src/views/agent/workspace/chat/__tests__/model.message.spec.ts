import { describe, expect, it } from 'vitest';

import { buildCopyText, groupToolBlocks, normalizeParts } from '../model';

const attachment = {
  ext: 'txt',
  id: 'att-1',
  kind: 'document' as const,
  mime: 'text/plain',
  name: 'kb-format.txt',
  size: 100,
  url: '/uploads/x.txt',
};

describe('normalizeParts', () => {
  it('文本 part 归一为 text block 并带流式标记', () => {
    const blocks = normalizeParts([
      { text: '正在统计', state: 'streaming', type: 'text' },
    ]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      kind: 'text',
      streaming: true,
    });
  });

  it('未知 part 直接丢弃', () => {
    const blocks = normalizeParts([
      { type: 'future-custom-thing', data: {} },
      { text: '保留', type: 'text' },
    ]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ kind: 'text' });
  });

  it('完成态文本 streaming 为 false', () => {
    const blocks = normalizeParts([
      { text: '完成', state: 'output-available', type: 'text' },
    ]);
    expect(blocks[0]).toMatchObject({ kind: 'text', streaming: false });
  });

  it('dynamic-tool 与 tool-xxx 都归一为工具块并提取名称', () => {
    const blocks = normalizeParts([
      {
        toolName: 'search_metrics',
        state: 'output-available',
        type: 'dynamic-tool',
      },
      { state: 'output-available', type: 'tool-query_metric' },
    ]);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ kind: 'tool', name: 'search_metrics' });
    expect(blocks[1]).toMatchObject({ kind: 'tool', name: 'query_metric' });
  });

  it('附件 part 归一为附件块并保留元信息', () => {
    const blocks = normalizeParts([{ data: attachment, type: 'attachment' }]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ kind: 'attachment', meta: attachment });
  });

  it('data-error 归一为错误块并给缺省文案', () => {
    const withMessage = normalizeParts([
      { data: { message: '当前不可用' }, type: 'data-error' },
    ]);
    expect(withMessage[0]).toMatchObject({
      kind: 'error',
      message: '当前不可用',
    });
    const fallback = normalizeParts([{ data: {}, type: 'data-error' }]);
    expect(fallback[0]).toMatchObject({
      kind: 'error',
      message: '当前不可用，请稍后再试',
    });
  });

  it('chart artifact 归一为图表块', () => {
    const spec = {
      markType: 'bar',
      dimension: 'dept',
      categories: ['总部'],
      measures: ['gmv'],
      series: [{ name: 'gmv', data: [1] }],
    };
    const blocks = normalizeParts([
      { data: { ...spec, type: 'chart' }, type: 'data-artifact' },
    ]);
    expect(blocks[0]).toMatchObject({
      kind: 'chart',
      spec: { ...spec, type: 'chart' },
    });
  });

  it('table artifact 归一为表格块', () => {
    const table = {
      artifactId: 'art-1',
      columns: ['部门', '人数'],
      preview: [{ 部门: '总部', 人数: 1 }],
      rowCount: 1,
    };
    const blocks = normalizeParts([
      { data: { ...table, type: 'table' }, type: 'data-artifact' },
    ]);
    expect(blocks[0]).toMatchObject({
      kind: 'table',
      artifact: { ...table, type: 'table' },
    });
  });

  it('多条 citation 聚合到同一个引用块', () => {
    const blocks = normalizeParts([
      { data: { chunkId: 'c1', type: 'citation' }, type: 'data-artifact' },
      { data: { chunkId: 'c2', type: 'citation' }, type: 'data-artifact' },
    ]);
    expect(blocks).toHaveLength(1);
    const citation = blocks[0] as unknown as { citations: unknown[] };
    expect(blocks[0]).toMatchObject({ kind: 'citation' });
    expect(citation.citations).toHaveLength(2);
  });

  it('空 parts 返回空块列表', () => {
    expect(normalizeParts([])).toEqual([]);
    expect(normalizeParts(undefined)).toEqual([]);
  });
});

describe('groupToolBlocks', () => {
  it('连续工具调用合并成一个执行过程分组', () => {
    const blocks = normalizeParts([
      { toolName: 'a', state: 'output-available', type: 'dynamic-tool' },
      { toolName: 'b', state: 'output-available', type: 'dynamic-tool' },
      { text: '结论', type: 'text' },
    ]);
    const grouped = groupToolBlocks(blocks);
    expect(grouped).toHaveLength(2);
    const group = grouped[0] as unknown as { tools: unknown[] };
    expect(grouped[0]).toMatchObject({ kind: 'tool-group' });
    expect(group.tools).toHaveLength(2);
    expect(grouped[1]).toMatchObject({ kind: 'text' });
  });

  it('非工具块打断分组，前后工具各自成组', () => {
    const blocks = normalizeParts([
      { toolName: 'a', state: 'output-available', type: 'dynamic-tool' },
      { text: '中间结论', type: 'text' },
      { toolName: 'b', state: 'output-available', type: 'dynamic-tool' },
    ]);
    const grouped = groupToolBlocks(blocks);
    expect(grouped).toHaveLength(3);
    expect(grouped[0]).toMatchObject({ kind: 'tool-group' });
    expect(grouped[1]).toMatchObject({ kind: 'text' });
    expect(grouped[2]).toMatchObject({ kind: 'tool-group' });
  });
});

describe('buildCopyText', () => {
  it('只取普通文本段落，去掉表格 / 工具 / 附件 / 图表', () => {
    const blocks = normalizeParts([
      { text: '**结论**：持平', type: 'text' },
      {
        text: '| 部门 | 人数 |\n| --- | --- |\n| 总部 | 1 |',
        type: 'text',
      },
      { toolName: 'a', state: 'output-available', type: 'dynamic-tool' },
      { data: attachment, type: 'attachment' },
    ]);
    const copied = buildCopyText(blocks);
    expect(copied).toContain('结论：持平');
    expect(copied).not.toContain('部门');
    expect(copied).not.toContain('search_metrics');
  });

  it('无文本块时复制源为空', () => {
    const blocks = normalizeParts([
      { toolName: 'a', state: 'output-available', type: 'dynamic-tool' },
    ]);
    expect(buildCopyText(blocks)).toBe('');
  });
});
