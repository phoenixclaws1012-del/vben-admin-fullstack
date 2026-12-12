import type { AgentApi } from '#/api/agent';

import { describe, expect, it } from 'vitest';

import {
  filterTools,
  formatLatency,
  indexToolUsage,
  kindLabel,
  trialDisabledReason,
  usageSuccessRate,
  usageSummary,
} from '../model';

function tool(overrides: Partial<AgentApi.Tool> = {}): AgentApi.Tool {
  return {
    description: '检索知识库',
    enabled: true,
    id: 't-1',
    inputSchema: {},
    key: 'search_knowledge',
    kind: 'read',
    name: '检索知识库',
    outputSchema: {},
    permissionCode: null,
    publishedReferenceCount: 0,
    referenceCount: 0,
    ...overrides,
  };
}

describe('filterTools', () => {
  const list = [
    tool(),
    tool({ id: 't-2', key: 'update_user', kind: 'write', name: '更新用户' }),
    tool({ enabled: false, id: 't-3', key: 'ask_user', kind: 'interactive' }),
  ];

  it('关键词匹配 Key 与名称', () => {
    expect(filterTools(list, { keyword: 'SEARCH' })).toHaveLength(1);
    expect(filterTools(list, { keyword: '用户' })).toHaveLength(1);
    expect(filterTools(list, { keyword: '无' })).toHaveLength(0);
  });

  it('类型与启停组合筛选', () => {
    expect(filterTools(list, { kind: 'read' })).toHaveLength(1);
    expect(filterTools(list, { enabled: false })).toHaveLength(1);
    expect(filterTools(list, { enabled: '', kind: '' })).toHaveLength(3);
  });
});

describe('kindLabel', () => {
  it('三种类型与未知值兜底', () => {
    expect(kindLabel('read')).toBe('只读');
    expect(kindLabel('write')).toBe('写入');
    expect(kindLabel('interactive')).toBe('交互');
    expect(kindLabel('other' as AgentApi.Tool['kind'])).toBe('交互');
  });
});

describe('trialDisabledReason', () => {
  it('只读工具可试运行，写入与交互给出原因', () => {
    expect(trialDisabledReason(tool())).toBe('');
    expect(trialDisabledReason(tool({ kind: 'write' }))).toContain('写入');
    expect(trialDisabledReason(tool({ kind: 'interactive' }))).toContain(
      '交互',
    );
  });
});

describe('运行概况', () => {
  const usage: AgentApi.ToolUsage = {
    calls: 8,
    failed: 1,
    key: 'query_metric',
    lastCalledAt: '2026-12-12T02:00:00.000Z',
    p95Ms: 820,
    succeeded: 7,
  };

  it('按 key 建索引，列表本地关联', () => {
    const index = indexToolUsage([usage]);
    expect(index.get('query_metric')).toEqual(usage);
    expect(index.get('missing')).toBeUndefined();
  });

  it('成功率保留一位小数，没有调用显示占位', () => {
    expect(usageSuccessRate(usage)).toBe('87.5%');
    expect(usageSuccessRate({ ...usage, calls: 0 })).toBe('—');
    expect(usageSuccessRate()).toBe('—');
  });

  it('耗时按毫秒 / 秒分档，空值占位', () => {
    expect(formatLatency(820)).toBe('820ms');
    expect(formatLatency(1200)).toBe('1.2s');
    expect(formatLatency(null)).toBe('—');
    expect(formatLatency(undefined)).toBe('—');
  });

  it('摘要串起调用、成功率与 P95，未调用明确说明', () => {
    expect(usageSummary(usage)).toBe('8 次 · 87.5% · 820ms');
    expect(usageSummary()).toBe('暂无调用');
    expect(usageSummary({ ...usage, calls: 0 })).toBe('暂无调用');
  });
});
