import type { AgentApi } from '#/api/agent';

/**
 * 工具注册表的纯逻辑：筛选、类型文案、试运行禁用原因。
 */

/** 编辑表单值 */
export interface ToolFormValues {
  changeNote?: string;
  deprecated: boolean;
  description: string;
  enabled: boolean;
  owner?: string;
  riskLevel: AgentApi.Tool['riskLevel'];
}

/** 列表筛选条件（接口返回全量数组，筛选在页面内完成） */
export interface ToolFilterValues {
  enabled?: '' | boolean;
  keyword?: string;
  kind?: '' | AgentApi.Tool['kind'];
  riskLevel?: '' | AgentApi.Tool['riskLevel'];
}

/**
 * 关键词、类型、启停三重筛选：Key、名称都参与匹配。
 *
 * @param list 工具列表
 * @param values 筛选条件
 */
export function filterTools(
  list: AgentApi.Tool[],
  values: ToolFilterValues,
): AgentApi.Tool[] {
  const keyword = (values.keyword ?? '').trim().toLowerCase();
  return list.filter((item) => {
    if (
      keyword &&
      !(
        item.key.toLowerCase().includes(keyword) ||
        item.name.toLowerCase().includes(keyword)
      )
    ) {
      return false;
    }
    if (values.kind && item.kind !== values.kind) return false;
    if (values.riskLevel && item.riskLevel !== values.riskLevel) return false;
    if (
      values.enabled !== undefined &&
      values.enabled !== '' &&
      item.enabled !== values.enabled
    ) {
      return false;
    }
    return true;
  });
}

/**
 * 工具类型文案：未知值回落「交互」，与后端枚举保持三条。
 *
 * @param kind 工具类型
 */
export function kindLabel(kind: AgentApi.Tool['kind']): string {
  if (kind === 'read') return '只读';
  if (kind === 'write') return '写入';
  return '交互';
}

/**
 * 风险等级文案与 Tag 颜色；未知值按低风险兜底。
 *
 * @param risk 风险等级
 */
export function riskMeta(risk: AgentApi.Tool['riskLevel']): {
  color: string;
  label: string;
} {
  if (risk === 'high') return { color: 'red', label: '高' };
  if (risk === 'medium') return { color: 'orange', label: '中' };
  return { color: 'green', label: '低' };
}

/**
 * 非只读工具的试运行入口禁用原因，与后端拒绝文案对齐。
 *
 * @param row 工具
 */
export function trialDisabledReason(row: AgentApi.Tool): string {
  if (row.kind === 'write') return '写入工具可能产生写操作，不支持试运行';
  if (row.kind === 'interactive') {
    return '交互工具需要等待用户交互，不支持试运行';
  }
  return '';
}

/**
 * 运行概况按 key 建索引：列表与概况分两个接口，页面内本地关联。
 *
 * @param items 概况列表
 */
export function indexToolUsage(
  items: AgentApi.ToolUsage[],
): Map<string, AgentApi.ToolUsage> {
  return new Map(items.map((item) => [item.key, item]));
}

/**
 * 成功率文案：窗口内没有调用时返回占位，保留一位小数。
 *
 * @param usage 运行概况
 */
export function usageSuccessRate(usage?: AgentApi.ToolUsage): string {
  if (!usage || usage.calls <= 0) return '—';
  return `${((usage.succeeded / usage.calls) * 100).toFixed(1)}%`;
}

/**
 * 耗时文案：1 秒以内按毫秒取整，超过按秒保留一位。
 *
 * @param ms 毫秒
 */
export function formatLatency(ms: null | number | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * 列表摘要：调用次数 · 成功率 · P95；从未调用时明确写「暂无调用」。
 *
 * @param usage 运行概况
 */
export function usageSummary(usage?: AgentApi.ToolUsage): string {
  if (!usage || usage.calls <= 0) return '暂无调用';
  return `${usage.calls} 次 · ${usageSuccessRate(usage)} · ${formatLatency(usage.p95Ms)}`;
}
