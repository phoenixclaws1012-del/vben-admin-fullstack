import { describe, expect, it } from 'vitest';

import { isSeparator, parseMarkdown, splitRow } from '../model';

describe('parseMarkdown', () => {
  it('普通文本返回单个文本段', () => {
    const segments = parseMarkdown('本月各部门新增用户数持平。');
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({
      kind: 'text',
      text: '本月各部门新增用户数持平。',
    });
  });

  it('识别 Markdown 表格：表头与数据行', () => {
    const text = [
      '部门 | 新增用户数',
      '--- | ---',
      '产品设计部 | 1',
      '前端组 | 1',
    ].join('\n');
    const segments = parseMarkdown(text);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toEqual({
      kind: 'table',
      headers: ['部门', '新增用户数'],
      rows: [
        ['产品设计部', '1'],
        ['前端组', '1'],
      ],
    });
  });

  it('单元格少于表头时按原样切分，不补空列', () => {
    const text = [
      '部门 | 新增用户数 | 备注',
      '--- | --- | ---',
      '后端组 | 1',
    ].join('\n');
    const segments = parseMarkdown(text);
    expect(segments[0]).toEqual({
      kind: 'table',
      headers: ['部门', '新增用户数', '备注'],
      rows: [['后端组', '1']],
    });
  });

  it('纯空行不产生多余文本段', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('\n\n')).toEqual([]);
  });

  it('分隔行判定：标准分隔行命中，普通行不命中', () => {
    expect(isSeparator('| --- | --- |')).toBe(true);
    expect(isSeparator('|---|:---:|')).toBe(true);
    expect(isSeparator('产品设计部 | 1')).toBe(false);
    expect(isSeparator('普通段落')).toBe(false);
  });

  it('含管道但无分隔行时按普通文本处理', () => {
    const segments = parseMarkdown('A | B 是并列关系，不是表格。');
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ kind: 'text' });
  });

  it('混合内容：文本 → 表格 → 文本', () => {
    const text = [
      '结论如下。',
      '部门 | 人数',
      '--- | ---',
      '总部 | 1',
      '以上为全部数据。',
    ].join('\n');
    const segments = parseMarkdown(text);
    expect(segments).toHaveLength(3);
    expect(segments[0]).toMatchObject({ kind: 'text', text: '结论如下。' });
    expect(segments[1]).toMatchObject({ kind: 'table' });
    expect(segments[2]).toMatchObject({
      kind: 'text',
      text: '以上为全部数据。',
    });
  });

  it('splitRow 去掉外层管道并去空白', () => {
    expect(splitRow('| 部门 | 人数 |')).toEqual(['部门', '人数']);
    expect(splitRow('后端组 | 2')).toEqual(['后端组', '2']);
  });
});
