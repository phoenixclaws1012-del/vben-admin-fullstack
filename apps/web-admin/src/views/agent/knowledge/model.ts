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
 * @param item 单个范围项
 */
export function aclItemLabel(item: string): string {
  if (item.startsWith('dept:')) return `部门 ${item.slice(5)}`;
  if (item.startsWith('role:')) return `角色 ${item.slice(5)}`;
  return item;
}

/**
 * ACL 整体文案：all 显示公开，其余逐项拼中文。
 *
 * @param scope 可见范围表达式
 */
export function aclLabel(scope: string): string {
  if (scope === 'all') return '公开';
  return scope
    .split(',')
    .map((item) => aclItemLabel(item))
    .join('、');
}
