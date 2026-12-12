import type { AgentApi } from '#/api/agent';

import { describe, expect, it } from 'vitest';

import {
  buildCopyFormValues,
  buildExportRows,
  buildModelOptions,
  buildPayload,
  buildToolOptions,
  filterGroups,
  getFormTitle,
  groupByKey,
  readErrorMessage,
} from '../model';

function def(overrides: Partial<AgentApi.Definition>): AgentApi.Definition {
  return {
    createTime: '2026-12-01 10:00:00',
    description: 'desc',
    fallbackModel: null,
    id: 'id-1',
    key: 'hr',
    maxSteps: 5,
    model: 'glm-4',
    name: 'HR',
    permissionScope: 'all',
    routingKeywords: ['请假'],
    status: 'draft',
    systemPrompt: 'prompt',
    timeoutMs: 90_000,
    tokenBudget: 8000,
    tools: [],
    updateTime: '2026-12-10 10:00:00',
    version: 1,
    ...overrides,
  };
}

function model(overrides: Partial<AgentApi.Model>): AgentApi.Model {
  return {
    capabilities: {},
    contextWindow: 32_000,
    id: 'm-1',
    key: 'glm-4',
    maxOutput: 4096,
    modelId: 'glm-4',
    priceCachedIn: 0,
    priceIn: 1,
    priceOut: 2,
    providerCode: 'zhipu',
    providerId: 'p-1',
    status: 1,
    ...overrides,
  };
}

function tool(overrides: Partial<AgentApi.Tool>): AgentApi.Tool {
  return {
    deprecated: false,
    description: 'desc',
    enabled: true,
    id: 't-1',
    inputSchema: {},
    key: 'search',
    kind: 'read',
    name: '检索',
    outputSchema: {},
    owner: null,
    permissionCode: null,
    publishedReferenceCount: 0,
    referenceCount: 0,
    revisionCount: 1,
    riskLevel: 'low',
    updatedAt: '2026-12-12T00:00:00.000Z',
    updatedByName: null,
    version: 1,
    ...overrides,
  };
}

describe('groupByKey', () => {
  it('同一 key 归并为一行，草稿优先展示、保留已发布版本', () => {
    const groups = groupByKey([
      def({ id: 'a', status: 'published', version: 1 }),
      def({ id: 'b', status: 'draft', version: 2 }),
    ]);
    expect(groups).toHaveLength(1);
    const [group] = groups;
    expect(group?.editTarget.id).toBe('b');
    expect(group?.published?.id).toBe('a');
    expect(group?.publishTarget?.id).toBe('b');
    expect(group?.draftCount).toBe(1);
    expect(group?.versions.map((item) => item.version)).toEqual([2, 1]);
  });

  it('只有已发布版本时展示 published，没有可发布目标', () => {
    const [group] = groupByKey([def({ status: 'published' })]);
    expect(group?.editTarget.status).toBe('published');
    expect(group?.publishTarget).toBeNull();
  });

  it('按 key 升序排列', () => {
    const groups = groupByKey([
      def({ id: 'x', key: 'ops' }),
      def({ id: 'y', key: 'hr' }),
    ]);
    expect(groups.map((item) => item.key)).toEqual(['hr', 'ops']);
  });
});

describe('filterGroups', () => {
  const groups = groupByKey([
    def({ id: 'a', key: 'hr', name: '人事助手' }),
    def({ id: 'b', key: 'ops', name: '运维助手' }),
  ]);

  it('空关键词返回全部', () => {
    expect(filterGroups(groups, '  ')).toHaveLength(2);
  });

  it('关键词同时匹配 Key 与名称，忽略大小写', () => {
    expect(filterGroups(groups, 'HR')).toHaveLength(1);
    expect(filterGroups(groups, '运维')).toHaveLength(1);
    expect(filterGroups(groups, '不存在')).toHaveLength(0);
  });
});

describe('buildPayload', () => {
  it('trim 文本、拆分关键词、空兜底模型转 null', () => {
    const payload = buildPayload({
      description: ' 路由描述 ',
      fallbackModel: '',
      key: 'hr',
      maxSteps: 6,
      model: 'glm-4',
      name: ' 人事 ',
      permissionScope: ' dept:1 ',
      routingKeywords: '请假, 考勤 ,,',
      systemPrompt: 'prompt',
      timeoutMs: 60_000,
      tokenBudget: 6000,
      tools: ['search_knowledge'],
    });
    expect(payload).toMatchObject({
      description: '路由描述',
      fallbackModel: null,
      name: '人事',
      permissionScope: 'dept:1',
      routingKeywords: ['请假', '考勤'],
      tools: ['search_knowledge'],
    });
  });

  it('可见范围留空时回落 all，工具缺省为空数组', () => {
    const payload = buildPayload({
      description: '',
      key: 'hr',
      maxSteps: 5,
      model: 'glm-4',
      name: 'HR',
      systemPrompt: '',
      timeoutMs: 90_000,
      tokenBudget: 8000,
    });
    expect(payload.permissionScope).toBe('all');
    expect(payload.tools).toEqual([]);
  });
});

describe('getFormTitle', () => {
  it('复制优先于编辑', () => {
    expect(
      getFormTitle({
        copyOf: def({ version: 3 }),
        definition: def({ status: 'published', version: 2 }),
      }),
    ).toBe('复制为草稿');
  });

  it('区分新增 / 线上 / 草稿', () => {
    expect(getFormTitle({ copyOf: null, definition: null })).toBe('新增 Agent');
    expect(
      getFormTitle({
        copyOf: null,
        definition: def({ status: 'published', version: 4 }),
      }),
    ).toBe('编辑线上 v4');
    expect(
      getFormTitle({ copyOf: null, definition: def({ status: 'draft' }) }),
    ).toBe('编辑草稿 v1');
  });
});

describe('下拉选项', () => {
  it('模型选项过滤向量模型，停用项置灰', () => {
    const options = buildModelOptions([
      model({
        capabilities: { embedding: true },
        key: 'embed',
        modelId: 'bge',
      }),
      model({ capabilities: {}, key: 'chat', modelId: 'glm-4' }),
      model({ capabilities: {}, key: 'off', modelId: 'old', status: 0 }),
    ]);
    expect(options.map((item) => item.value)).toEqual(['chat', 'off']);
    expect(options[1]?.disabled).toBe(true);
    expect(options[1]?.label).toContain('停用');
  });

  it('工具选项保留停用项并标注', () => {
    const options = buildToolOptions([
      tool({ enabled: true, key: 'search', name: '检索' }),
      tool({ enabled: false, key: 'chart', name: '图表' }),
    ]);
    expect(options[1]?.label).toBe('图表（chart） · 停用');
  });
});

describe('buildCopyFormValues', () => {
  it('派生副本 Key 与名称，不带 id', () => {
    const values = buildCopyFormValues(def({ key: 'hr', name: '人事' }));
    expect(values.key).toBe('hr-copy');
    expect(values.name).toBe('人事 副本');
    expect(values.routingKeywords).toBe('请假');
  });
});

describe('buildExportRows', () => {
  it('生效版本与草稿数转成可读文案', () => {
    const [row] = buildExportRows(
      groupByKey([def({ id: 'a', status: 'published', version: 2 })]),
    );
    expect(row).toMatchObject({
      currentVersion: 'v2',
      draftCountText: '—',
      fallbackModel: '—',
    });
  });

  it('未发布时显示未发布', () => {
    const [row] = buildExportRows(groupByKey([def({ id: 'a' })]));
    expect(row?.currentVersion).toBe('未发布');
  });
});

describe('readErrorMessage', () => {
  it('优先后端 error 字段', () => {
    expect(
      readErrorMessage({ response: { data: { error: '已发布版本不能删除' } } }),
    ).toBe('已发布版本不能删除');
  });

  it('兜底 Error.message 与字符串', () => {
    expect(readErrorMessage(new Error('boom'))).toBe('boom');
    expect(readErrorMessage('plain')).toBe('plain');
  });
});
