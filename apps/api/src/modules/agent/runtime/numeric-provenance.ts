/**
 * 数值溯源。
 *
 * 验收要求「数值 100% 来自工具」，提示词约束不可靠，这里做结构校验：
 * 抽取答案里带单位、千分位或百分号的数值，逐个回查本次 run 的工具输出；
 * 找不到来源的数值判为编造，由 runtime 替换成降级文案。
 */

/** 带单位的数值；不带单位的年份、月份、序号不纳入校验 */
const NUMBER_PATTERN =
  /(-?\d[\d,]*(?:\.\d+)?)\s*(%|％|人|次|个|条|元|万元|亿元|毫秒|秒|分钟|小时|天|月)/g;

/** 校验结果 */
export interface ProvenanceResult {
  /** 是否全部可溯源 */
  ok: boolean;
  /** 找不到来源的数值 */
  unknown: string[];
}

/**
 * 抽取需要校验的数值（原文形态）。
 *
 * @param text 答案文本
 */
export function extractNumericClaims(text: string): string[] {
  const claims: string[] = [];
  for (const match of text.matchAll(NUMBER_PATTERN)) {
    claims.push(match[0].trim());
  }
  return claims;
}

/**
 * 校验答案里的数值是否都能在工具输出或已确认槽位里找到。
 *
 * @param answer 答案文本
 * @param sources 工具输出文本（含格式化前的原始值）
 * @param allowed 额外放行的数值，例如时间范围里的年月日
 */
export function verifyNumericProvenance(
  answer: string,
  sources: string[],
  allowed: string[] = [],
): ProvenanceResult {
  const sourceNumbers = new Set<string>();
  for (const text of [...sources, ...allowed]) {
    for (const value of toNumbers(text)) sourceNumbers.add(value);
  }
  const unknown: string[] = [];
  for (const claim of extractNumericClaims(answer)) {
    const value = normalize(claim);
    if (!value) continue;
    if (!sourceNumbers.has(value)) unknown.push(claim);
  }
  return { ok: unknown.length === 0, unknown };
}

/**
 * 从一段文本里抽出所有数字，统一成去千分位、去尾零的形态。
 *
 * @param text 文本
 */
export function toNumbers(text: string): string[] {
  const found: string[] = [];
  for (const match of String(text).matchAll(/-?\d[\d,]*(?:\.\d+)?/g)) {
    const value = normalize(match[0]);
    if (value) found.push(value);
  }
  return found;
}

/**
 * 归一化：去千分位、去负号以外的符号、保留最多两位小数并去尾零。
 *
 * @param raw 原始数字片段
 */
function normalize(raw: string): null | string {
  const cleaned = raw.replaceAll(',', '').replaceAll(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return String(Number(value.toFixed(2)));
}
