/**
 * 把文件 URL 归一为站内 `/uploads/...` 路径。
 *
 * 支持绝对地址、相对地址、带查询串或锚点的地址；非站内上传路径返回空串。
 *
 * @param raw 原始 URL
 */
export function normalizeFileUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let value = raw.trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    try {
      value = new URL(value).pathname;
    } catch {
      return '';
    }
  }
  value = value.split('?')[0]?.split('#')[0] ?? '';
  return value.startsWith('/uploads/') ? value : '';
}

/**
 * 从富文本 HTML 中提取去重后的站内图片地址。
 *
 * 只处理 `<img src="...">`，忽略外链与重复地址，供引用计数同步使用。
 *
 * @param html 富文本内容
 */
export function extractFileUrls(html: null | string | undefined): string[] {
  if (!html) return [];
  const urls = new Set<string>();
  const pattern = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const match of html.matchAll(pattern)) {
    const url = normalizeFileUrl(match[1]);
    if (url) urls.add(url);
  }
  return [...urls];
}
