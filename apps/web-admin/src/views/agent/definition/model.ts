import type { AgentApi } from '#/api/agent';

/**
 * Agent 定义页的纯逻辑。
 *
 * 这里不碰 Vue 响应式与 DOM：归并版本、构造提交体、生成下拉选项、
 * 解析错误文案都在这一层，页面只负责编排与展示。
 */

/** 定义表单值 */
export interface DefinitionFormValues {
  description: string;
  fallbackModel?: string;
  key: string;
  maxSteps: number;
  model: string;
  name: string;
  permissionScope?: string;
  routingKeywords?: string;
  systemPrompt: string;
  timeoutMs: number;
  tokenBudget: number;
  tools?: string[];
}

/** 下拉选项 */
export interface SelectOption {
  disabled?: boolean;
  label: string;
  value: string;
}

/** 按 key 归并后的一行：versions 为该 key 的全部版本，供版本历史使用 */
export interface DefinitionGroup {
  key: string;
  name: string;
  model: string;
  fallbackModel: null | string;
  updateTime: string;
  published: AgentApi.Definition | null;
  drafts: AgentApi.Definition[];
  draftCount: number;
  editTarget: AgentApi.Definition;
  publishTarget: AgentApi.Definition | null;
  versions: AgentApi.Definition[];
}

/** 表单弹窗数据：新增时两个字段都为 null */
export interface DefinitionFormData {
  /** 要编辑的版本；复制场景为 null */
  definition: AgentApi.Definition | null;
  /** 复制为草稿的模板版本 */
  copyOf: AgentApi.Definition | null;
}

/**
 * 把同一 key 的全部版本归并成一行。
 *
 * 展示优先级：草稿 > 已发布；都没有时跳过该 key。
 *
 * @param list 定义列表（含所有版本）
 */
export function groupByKey(list: AgentApi.Definition[]): DefinitionGroup[] {
  const byKey = new Map<string, AgentApi.Definition[]>();
  for (const item of list) {
    const bucket = byKey.get(item.key) ?? [];
    bucket.push(item);
    byKey.set(item.key, bucket);
  }
  const grouped: DefinitionGroup[] = [];
  for (const [key, versions] of byKey) {
    const sorted = versions.toSorted((a, b) => b.version - a.version);
    const drafts = sorted.filter((v) => v.status === 'draft');
    const published = sorted.find((v) => v.status === 'published') ?? null;
    const display = drafts[0] ?? published;
    if (!display) continue;
    grouped.push({
      key,
      name: display.name,
      model: display.model,
      fallbackModel: display.fallbackModel,
      updateTime: display.updateTime,
      published,
      drafts,
      draftCount: drafts.length,
      editTarget: display,
      publishTarget: drafts[0] ?? null,
      versions: sorted,
    });
  }
  return grouped.toSorted((a, b) => a.key.localeCompare(b.key));
}

/**
 * 按关键词过滤归并后的行：Key 与名称都参与匹配。
 *
 * @param groups 归并结果
 * @param keyword 原始关键词
 */
export function filterGroups(
  groups: DefinitionGroup[],
  keyword: string,
): DefinitionGroup[] {
  const query = keyword.trim().toLowerCase();
  if (!query) return groups;
  return groups.filter(
    (group) =>
      group.key.toLowerCase().includes(query) ||
      group.name.toLowerCase().includes(query),
  );
}

/**
 * 构造新增 / 更新的提交体。
 *
 * @param values 表单值
 */
export function buildPayload(
  values: DefinitionFormValues,
): Partial<AgentApi.Definition> & { tools: string[] } {
  return {
    description: values.description.trim(),
    fallbackModel: values.fallbackModel || null,
    maxSteps: values.maxSteps,
    model: values.model,
    name: values.name.trim(),
    permissionScope: values.permissionScope?.trim() || 'all',
    routingKeywords: splitList(values.routingKeywords ?? ''),
    systemPrompt: values.systemPrompt,
    timeoutMs: values.timeoutMs,
    tokenBudget: values.tokenBudget,
    tools: values.tools ?? [],
  };
}

/**
 * 逗号分隔文本转数组：逐项 trim，丢弃空项。
 *
 * @param text 原始文本
 */
export function splitList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * 从异常里取可读文案：优先后端 error/message 字段，兜底 Error.message。
 *
 * @param error 任意异常
 */
export function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * 主模型 / 兜底模型下拉：过滤向量模型，停用项置灰但保留。
 *
 * @param models 模型列表
 */
export function buildModelOptions(models: AgentApi.Model[]): SelectOption[] {
  return models
    .filter((item) => !item.capabilities?.embedding)
    .map((item) => ({
      disabled: item.status !== 1,
      label: `${item.modelId}${item.status === 1 ? '' : ' · 停用'}`,
      value: item.key,
    }));
}

/**
 * 工具下拉：停用项置灰但保留，避免历史配置丢项。
 *
 * @param tools 工具列表
 */
export function buildToolOptions(tools: AgentApi.Tool[]): SelectOption[] {
  return tools.map((item) => ({
    disabled: !item.enabled,
    label: `${item.name}（${item.key}）${item.enabled ? '' : ' · 停用'}`,
    value: item.key,
  }));
}

/**
 * 编辑已有版本：原样回填。
 *
 * @param definition 待编辑版本
 */
export function buildDefinitionFormValues(
  definition: AgentApi.Definition,
): DefinitionFormValues {
  return {
    description: definition.description,
    fallbackModel: definition.fallbackModel ?? undefined,
    key: definition.key,
    maxSteps: definition.maxSteps,
    model: definition.model,
    name: definition.name,
    permissionScope: definition.permissionScope,
    routingKeywords: definition.routingKeywords.join(','),
    systemPrompt: definition.systemPrompt,
    timeoutMs: definition.timeoutMs,
    tokenBudget: definition.tokenBudget,
    tools: definition.tools,
  };
}

/**
 * 复制为草稿：继承配置，Key / 名称派生副本标识，不带 id 与发布状态。
 *
 * @param source 模板版本
 */
export function buildCopyFormValues(
  source: AgentApi.Definition,
): DefinitionFormValues {
  return {
    ...buildDefinitionFormValues(source),
    key: `${source.key}-copy`,
    name: `${source.name} 副本`,
  };
}

/**
 * 新增时的默认值。
 */
export function buildCreateFormValues(): DefinitionFormValues {
  return {
    description: '',
    fallbackModel: undefined,
    key: '',
    maxSteps: 5,
    model: '',
    name: '',
    permissionScope: 'all',
    routingKeywords: '',
    systemPrompt: '',
    timeoutMs: 90_000,
    tokenBudget: 8000,
    tools: [],
  };
}

/**
 * 弹窗标题：复制 > 编辑线上 > 编辑草稿 > 新增。
 *
 * @param data 弹窗数据
 */
export function getFormTitle(data: DefinitionFormData): string {
  if (data.copyOf) return '复制为草稿';
  if (!data.definition) return '新增 Agent';
  if (data.definition.status === 'published') {
    return `编辑线上 v${data.definition.version}`;
  }
  return `编辑草稿 v${data.definition.version}`;
}

/**
 * 导出用的行数据：字段顺序与 exportColumns 对齐。
 *
 * @param groups 归并后的行
 */
export function buildExportRows(
  groups: DefinitionGroup[],
): Record<string, unknown>[] {
  return groups.map((group) => ({
    key: group.key,
    name: group.name,
    currentVersion: group.published ? `v${group.published.version}` : '未发布',
    draftCountText: group.draftCount > 0 ? `草稿 ${group.draftCount}` : '—',
    model: group.model,
    fallbackModel: group.fallbackModel ?? '—',
    updateTime: group.updateTime,
  }));
}
