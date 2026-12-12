/**
 * 知识库列表的纯逻辑：状态元数据兜底、时间格式化、ACL 文案。
 *
 * 状态元数据统一由 shared/status.ts 维护，这里转出 `statusMeta` 以保持既有引用不变。
 */
export { knowledgeStatusMeta as statusMeta } from '../shared/status';

/**
 * 本地时间格式；空值显示破折号。
 *
 * @param value ISO 时间串
 */
export function formatTime(value: string): string {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

/**
 * ACL 单项文案：dept / role 前缀转中文，其余原样展示。
 *
 * 部门 ID 有名称映射时显示名称，避免直接把 UUID 摆到列表里。
 *
 * @param item 单个范围项
 * @param names 可选的 ID → 名称映射（部门 / 角色）
 */
export function aclItemLabel(
  item: string,
  names?: Record<string, string>,
): string {
  if (item.startsWith('dept:')) {
    const id = item.slice(5);
    return `部门 ${names?.[id] ?? id}`;
  }
  if (item.startsWith('role:')) {
    const id = item.slice(5);
    return `角色 ${names?.[id] ?? id}`;
  }
  return item;
}

/**
 * ACL 整体文案：all 显示公开，其余逐项拼中文。
 *
 * @param scope 可见范围表达式
 * @param names 可选的 ID → 名称映射
 */
export function aclLabel(
  scope: string,
  names?: Record<string, string>,
): string {
  if (scope === 'all') return '公开';
  return scope
    .split(',')
    .map((item) => aclItemLabel(item, names))
    .join('、');
}
