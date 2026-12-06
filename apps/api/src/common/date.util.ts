/** 默认展示时区，可通过 APP_TIMEZONE 覆盖。 */
const DEFAULT_TIME_ZONE = process.env.APP_TIMEZONE || 'Asia/Shanghai';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

/**
 * 获取指定时区的日期时间格式化器。
 *
 * @param timeZone IANA 时区名
 */
function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    month: '2-digit',
    second: '2-digit',
    timeZone,
    year: 'numeric',
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

/**
 * 把 Date 格式化为 `YYYY-MM-DD HH:mm:ss`。
 *
 * 数据库存的是 UTC 时间，接口默认按 Asia/Shanghai 输出，
 * 避免前端直接拿到 ISO 字符串或时间戳。
 *
 * @param value 日期对象
 * @param timeZone IANA 时区名
 */
export function formatDateTime(
  value: Date,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  if (Number.isNaN(value.getTime())) return '';
  const parts = getFormatter(timeZone).formatToParts(value);
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}:${values.second}`;
}

/**
 * 递归把响应对象里的 Date 转成格式化字符串。
 *
 * 只处理普通对象与数组，Buffer、函数、基础类型原样返回；
 * 限制递归深度，避免异常结构导致栈溢出。
 *
 * @param input 任意响应数据
 * @param timeZone IANA 时区名
 * @param depth 当前递归深度
 */
export function formatDatesDeep<T>(
  input: T,
  timeZone = DEFAULT_TIME_ZONE,
  depth = 0,
): T {
  if (input instanceof Date) {
    return formatDateTime(input, timeZone) as unknown as T;
  }
  if (input === null || typeof input !== 'object' || depth > 20) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) =>
      formatDatesDeep(item, timeZone, depth + 1),
    ) as unknown as T;
  }
  if (Buffer.isBuffer(input)) {
    return input;
  }
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    output[key] = formatDatesDeep(value, timeZone, depth + 1);
  }
  return output as T;
}
