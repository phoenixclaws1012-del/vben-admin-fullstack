type QueryValue = unknown;

/** 取查询参数的首个字符串值（兼容同名参数重复的场景） */
export function firstString(value: QueryValue): string {
  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' ? first : '';
  }
  return typeof value === 'string' ? value : '';
}

/** 取查询参数的首个整数值 */
export function firstInt(value: QueryValue, defaultValue: number): number {
  const parsed = Number.parseInt(firstString(value), 10);
  return Number.isNaN(parsed) ? defaultValue : parsed;
}

/** 布尔查询参数：'true' / '1' 视为 true */
export function firstBool(value: QueryValue): boolean {
  const raw = firstString(value).toLowerCase();
  return raw === 'true' || raw === '1';
}

/** 解析分页参数，最大 pageSize 保护 */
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
