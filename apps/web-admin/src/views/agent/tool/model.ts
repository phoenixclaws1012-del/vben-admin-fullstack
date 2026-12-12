import type { AgentApi } from '#/api/agent';

/**
 * 工具注册表的纯逻辑：筛选、类型文案、试运行禁用原因。
 */

/** 编辑表单值 */
export interface ToolFormValues {
  description: string;
  enabled: boolean;
}

/** 列表筛选条件（接口返回全量数组，筛选在页面内完成） */
export interface ToolFilterValues {
  enabled?: '' | boolean;
  keyword?: string;
  kind?: '' | AgentApi.Tool['kind'];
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
