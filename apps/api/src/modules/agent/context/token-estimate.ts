/**
 * 上下文 token 估算。
 *
 * 不引 tokenizer：中文按 1 字 1 token、其余按 4 字符 1 token 估算，
 * 偏保守（宁高不低），用于预算裁剪与摘要触发，不用于计费。
 */

/** 估算一段文本的 token 数 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const zh = (text.match(/[\u4E00-\u9FFF]/g) ?? []).length;
  const rest = Math.max(0, text.length - zh);
  return Math.ceil(zh + rest / 4);
}

/** 估算消息 parts 的 token 数，只统计文本与工具摘要 */
export function estimatePartsTokens(parts: unknown[]): number {
  let total = 0;
  for (const part of parts) {
    if (!part || typeof part !== 'object') continue;
    const typed = part as Record<string, unknown>;
    if (typeof typed.text === 'string') total += estimateTokens(typed.text);
    if (typeof typed.input === 'object' && typed.input !== null) {
      total += estimateTokens(JSON.stringify(typed.input));
    }
    if (typeof typed.output === 'object' && typed.output !== null) {
      total += estimateTokens(JSON.stringify(typed.output));
    }
  }
  return total;
}
