/**
 * multer 上传文件名编码还原。
 *
 * busboy 默认按 latin1 解析 multipart 文件名，UTF-8 中文会被拆成 latin1 扩展字符（mojibake）。
 * 这里做保守还原：仅在判定为 latin1→utf8 乱码时才 `Buffer.from(name,'latin1').toString('utf8')`，
 * 已正确的中文名、纯英文、合法带重音字符都不会被二次解码破坏。
 */

/** 判定是否为看起来像 latin1 扩展字符（乱码标志位） */
const MOJIBAKE_CHAR = /[À-ÿÄ-Öä-ö]/;
/** 已正确的 CJK 字符 */
const CJK = /[一-鿿]/;
/**
 * 安全还原乱码文件名。
 *
 * 判据（任一不满足则保留原名）：
 * - 原串不含 CJK（已正确，避免二次解码）；
 * - 原串含 latin1 扩展字符（纯 ASCII 不动）；
 * - 还原后不含 U+FFFD 替换符；
 * - 还原后含非 latin1 文字（说明确实是被拆字节的多字节文本）。
 */
export function restoreMojibakeName(input: string): string {
  if (!input) return input;
  if (CJK.test(input)) return input;
  if (!MOJIBAKE_CHAR.test(input)) return input;

  const restored = Buffer.from(input, 'latin1').toString('utf8');
  if (restored.includes('�') || restored === input) return input;
  // 还原后必须出现超出 latin1 范围的文字（CJK 等），否则视为误判
  const hasNonLatin1 = [...restored].some(
    (ch) => (ch.codePointAt(0) ?? 0) > 0xff,
  );
  if (!hasNonLatin1) return input;
  return restored;
}

/** 去掉路径、首尾空白并还原编码，限制长度（`..` 路径段已在 split 时剔除） */
export function normalizeUploadName(name: string): string {
  const base = (name || 'file').split(/[\\/]/).pop()?.trim() || 'file';
  return restoreMojibakeName(base).slice(0, 255);
}
