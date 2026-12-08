/** cron 单个字段允许的取值范围 */
interface FieldRange {
  /** 字段名，用于错误提示 */
  label: string;
  /** 最小值 */
  min: number;
  /** 最大值 */
  max: number;
}

/** 解析后的 cron 规则 */
export interface CronSpec {
  /** 月份集合（1-12） */
  months: Set<number>;
  /** 日期集合（1-31） */
  days: Set<number>;
  /** 星期集合（0-6，0 为周日） */
  weekdays: Set<number>;
  /** 小时集合（0-23） */
  hours: Set<number>;
  /** 分钟集合（0-59） */
  minutes: Set<number>;
  /** 日期字段是否写了 *，标准 cron 的「日/周」取或关系需要区分 */
  anyDay: boolean;
  /** 星期字段是否写了 * */
  anyWeekday: boolean;
}

const MINUTE_RANGE: FieldRange = { label: '分钟', max: 59, min: 0 };
const HOUR_RANGE: FieldRange = { label: '小时', max: 23, min: 0 };
const DAY_RANGE: FieldRange = { label: '日期', max: 31, min: 1 };
const MONTH_RANGE: FieldRange = { label: '月份', max: 12, min: 1 };
const WEEKDAY_RANGE: FieldRange = { label: '星期', max: 7, min: 0 };

/** 解析结果缓存，避免调度器每轮重复解析 */
const CACHE = new Map<string, CronSpec>();

/**
 * 校验 cron 表达式，合法返回 null，否则返回错误提示。
 *
 * 只支持 5 段式：分 时 日 月 周，允许星号、斜杠步长、区间与逗号列表。
 *
 * @param expression cron 表达式
 */
export function validateCron(expression: string): null | string {
  try {
    parseCron(expression);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'cron 表达式不合法';
  }
}

/**
 * 判断给定时间是否命中 cron 表达式。
 *
 * 标准 cron 语义：日期与星期都没有写 `*` 时取「或」，否则取「与」。
 *
 * @param expression cron 表达式
 * @param date 待判断时间
 */
export function cronMatches(expression: string, date: Date): boolean {
  const spec = parseCron(expression);
  if (!spec.minutes.has(date.getMinutes())) return false;
  if (!spec.hours.has(date.getHours())) return false;
  if (!spec.months.has(date.getMonth() + 1)) return false;

  const dayMatched = spec.days.has(date.getDate());
  const weekdayMatched = spec.weekdays.has(date.getDay());
  if (spec.anyDay || spec.anyWeekday) {
    return (spec.anyDay || dayMatched) && (spec.anyWeekday || weekdayMatched);
  }
  return dayMatched || weekdayMatched;
}

/**
 * 解析 cron 表达式并缓存。
 *
 * @param expression cron 表达式
 */
export function parseCron(expression: string): CronSpec {
  const text = String(expression ?? '')
    .trim()
    .replaceAll(/\s+/g, ' ');
  if (!text) throw new Error('cron 表达式不能为空');
  const cached = CACHE.get(text);
  if (cached) return cached;

  const parts = text.split(' ');
  if (parts.length !== 5) {
    throw new Error('cron 表达式需要 5 段：分 时 日 月 周');
  }
  const [minute = '', hour = '', day = '', month = '', weekday = ''] = parts;
  const spec: CronSpec = {
    anyDay: day.trim() === '*',
    anyWeekday: weekday.trim() === '*',
    days: parseField(day, DAY_RANGE),
    hours: parseField(hour, HOUR_RANGE),
    minutes: parseField(minute, MINUTE_RANGE),
    months: parseField(month, MONTH_RANGE),
    weekdays: normalizeWeekday(parseField(weekday, WEEKDAY_RANGE)),
  };
  CACHE.set(text, spec);
  return spec;
}

/**
 * 解析单个字段。
 *
 * @param text 字段文本
 * @param range 取值范围
 */
function parseField(text: string, range: FieldRange): Set<number> {
  const value = text.trim();
  if (!value) throw new Error(`${range.label}字段不能为空`);
  const result = new Set<number>();
  for (const part of value.split(',')) {
    parsePart(part.trim(), range, result);
  }
  if (result.size === 0) throw new Error(`${range.label}字段没有有效取值`);
  return result;
}

/**
 * 解析列表中的单个片段，如星号、星号加步长、区间、区间加步长与单值。
 *
 * @param part 片段
 * @param range 取值范围
 * @param result 结果集合
 */
function parsePart(part: string, range: FieldRange, result: Set<number>) {
  if (!part) throw new Error(`${range.label}字段包含空片段`);
  const [base = '', stepText] = part.split('/');
  const step = stepText === undefined ? 1 : Number(stepText);
  if (!Number.isInteger(step) || step <= 0) {
    throw new Error(`${range.label}字段的步长必须是正整数`);
  }

  let start = range.min;
  let end = range.max;
  if (base !== '*') {
    if (base.includes('-')) {
      const [startText, endText] = base.split('-');
      start = Number(startText);
      end = Number(endText);
    } else {
      start = Number(base);
      end = start;
    }
  }
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < range.min ||
    end > range.max ||
    start > end
  ) {
    throw new Error(`${range.label}字段超出范围 ${range.min}-${range.max}`);
  }
  for (let value = start; value <= end; value += step) {
    result.add(value);
  }
}

/** 星期字段允许 7 表示周日，统一归一到 0 */
function normalizeWeekday(values: Set<number>) {
  const result = new Set<number>();
  for (const value of values) {
    result.add(value === 7 ? 0 : value);
  }
  return result;
}
