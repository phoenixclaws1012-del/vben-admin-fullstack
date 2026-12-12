import type { MetricComparison, MetricComparisonResult } from '@vben/contracts';

/** 对比窗口 */
export interface MetricComparisonWindow {
  /** 起始日 YYYY-MM-DD */
  from: string;
  /** 结束日 YYYY-MM-DD */
  to: string;
  /** 人话标签 */
  label: string;
}

/**
 * 计算周期对比窗口。
 *
 * - `previous_period`：紧邻当前窗口之前、长度相同的窗口；
 * - `previous_year`：当前窗口整体前移一年，2 月 29 日回落到 2 月 28 日。
 *
 * 日期统一按 UTC 做自然日加减，避免服务器本地时区影响边界。
 *
 * @param from 当前起始日
 * @param to 当前结束日
 * @param comparison 对比方式
 */
export function resolveComparisonWindow(
  from: string,
  to: string,
  comparison: MetricComparison,
): MetricComparisonWindow | null {
  if (comparison === 'none') return null;
  if (comparison === 'previous_year') {
    return {
      from: shiftYear(from, -1),
      label: '去年同期',
      to: shiftYear(to, -1),
    };
  }
  const span = daysBetween(from, to) + 1;
  const previousTo = addDays(from, -1);
  return {
    from: addDays(previousTo, -(span - 1)),
    label: '上一周期',
    to: previousTo,
  };
}

/**
 * 计算当前值与对比值的差与百分比。
 *
 * 对比值为 0 时百分比无意义，返回 null；任一值缺失也返回 null。
 *
 * @param current 当前值
 * @param previous 对比值
 */
export function compareValues(
  current: null | number,
  previous: null | number,
): Pick<MetricComparisonResult, 'delta' | 'deltaPct'> {
  if (current === null || previous === null) {
    return { delta: null, deltaPct: null };
  }
  const delta = current - previous;
  return {
    delta,
    deltaPct:
      previous === 0 ? null : Number(((delta / previous) * 100).toFixed(2)),
  };
}

/** YYYY-MM-DD 加减自然日 */
export function addDays(dateText: string, days: number): string {
  const date = parseDate(dateText);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

/** 两个自然日之间的天数差（to - from） */
export function daysBetween(from: string, to: string): number {
  const start = parseDate(from).getTime();
  const end = parseDate(to).getTime();
  return Math.round((end - start) / 86_400_000);
}

/** 年份平移，月末与闰日按目标月最大天数收敛 */
function shiftYear(dateText: string, years: number): string {
  const date = parseDate(dateText);
  const year = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const day = Math.min(date.getUTCDate(), daysInMonth(year, month));
  return formatDate(new Date(Date.UTC(year, month, day)));
}

/** 指定年月的天数 */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** 严格解析 YYYY-MM-DD，调用方已完成格式校验 */
function parseDate(text: string): Date {
  const [year = 0, month = 1, day = 1] = text.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** 输出 YYYY-MM-DD */
function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
