import type { Dayjs } from 'dayjs';

import type { AgentApi } from '#/api/agent';

import { createDateRangeCodec } from '#/utils/date-range-codec';

import { actionOptions, resourceOptions } from './data';

/**
 * 变更记录的纯逻辑：筛选条件、查询参数、文案与摘要。
 *
 * 只做数据整形，不发请求；列表页负责把 query 结果交给表格。
 */

/** 页面筛选状态 */
export interface AuditFilters {
  action?: string;
  actorId?: string;
  range?: [Dayjs, Dayjs] | null;
  resourceKey?: string;
  resourceType?: string;
}

/** 复用日期区间编解码：Dayjs 区间转 ISO 闭区间 startTime / endTime */
const rangeCodec = createDateRangeCodec<{
  range?: [Dayjs, Dayjs];
}>()({
  endField: 'endTime',
  rangeField: 'range',
  startField: 'startTime',
  withTime: false,
});

/**
 * 把筛选状态转成请求参数：空串转 undefined，日期区间转 ISO。
 *
 * @param filters 页面筛选状态
 */
export function buildAuditQuery(filters: AuditFilters) {
  const { endTime, startTime } = rangeCodec.encode({
    range: filters.range ?? undefined,
  });
  return {
    action: filters.action || undefined,
    actorId: filters.actorId || undefined,
    endTime,
    resourceKey: filters.resourceKey || undefined,
    resourceType: filters.resourceType || undefined,
    startTime,
  };
}

/**
 * 动作文案；未登记的动作原样返回。
 *
 * @param action 后端动作常量
 */
export function actionLabel(action: string): string {
  return actionOptions.find((item) => item.value === action)?.label ?? action;
}

/**
 * 资源类型文案；未登记的类型原样返回。
 *
 * @param resourceType 后端资源类型
 */
export function resourceLabel(resourceType: string): string {
  return (
    resourceOptions.find((item) => item.value === resourceType)?.label ??
    resourceType
  );
}

/**
 * 本地时间格式；空值显示破折号。
 *
 * @param value ISO 时间串
 */
export function formatTime(value: string): string {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

/**
 * 变更字段摘要：合并 before/after 两侧出现过的字段名。
 *
 * @param row 审计记录
 */
export function summaryText(row: AgentApi.AuditLog): string {
  const keys = new Set([
    ...Object.keys(row.before ?? {}),
    ...Object.keys(row.after ?? {}),
  ]);
  return keys.size > 0 ? [...keys].join('、') : '无字段变化';
}
