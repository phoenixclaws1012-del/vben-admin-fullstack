type QueryValue = unknown;

/**
 * 取查询参数的首个字符串值。
 *
 * 同名参数重复出现时取第一个，非字符串返回空串。
 *
 * @param value 原始查询值
 */
export function firstString(value: QueryValue): string {
  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' ? first : '';
  }
  return typeof value === 'string' ? value : '';
}

/**
 * 取查询参数的首个整数值。
 *
 * 兼容两类入参：原始查询字符串（如 `"20"`），以及经过 DTO
 * `@Type(() => Number)` 转换后的数字（如 `20`）。
 *
 * @param value 原始查询值
 * @param defaultValue 无法解析时使用的默认值
 */
export function firstInt(value: QueryValue, defaultValue: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.trunc(raw);
  }
  if (typeof raw === 'string') {
    const parsed = Number.parseInt(raw, 10);
    return Number.isNaN(parsed) ? defaultValue : parsed;
  }
  return defaultValue;
}

/**
 * 布尔查询参数，true 或 1 视为 true。
 *
 * @param value 原始查询值
 */
export function firstBool(value: QueryValue): boolean {
  const raw = firstString(value).toLowerCase();
  return raw === 'true' || raw === '1';
}

/**
 * 解析分页参数，并对页码和每页条数做边界保护。
 *
 * @param page 页码，从 1 开始
 * @param pageSize 每页条数
 * @param defaultSize 未传时的默认条数
 * @param maxSize 允许的最大条数
 */
export function parsePaging(
  page: QueryValue,
  pageSize: QueryValue,
  defaultSize = 20,
  maxSize = 200,
) {
  return {
    page: Math.max(1, firstInt(page, 1)),
    pageSize: Math.min(maxSize, Math.max(1, firstInt(pageSize, defaultSize))),
  };
}
