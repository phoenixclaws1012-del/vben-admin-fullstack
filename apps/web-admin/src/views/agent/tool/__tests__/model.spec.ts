import type { AgentApi } from '#/api/agent';

import { describe, expect, it } from 'vitest';

import { filterTools, kindLabel, trialDisabledReason } from '../model';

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
