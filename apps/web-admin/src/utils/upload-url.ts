import { useAccessStore } from '@vben/stores';

/** 富文本里指向上传目录的属性，只处理 src / href 上的值 */
const UPLOAD_ATTR = /((?:href|src)\s*=\s*)(["'])(\/uploads\/[^"']*)\2/gi;

/**
 * 给站内上传链接补访问凭证。
 *
 * `/uploads/**` 已改成受控出口，浏览器直接打开图片或链接带不了请求头，
 * 只能把 token 放进查询串。后端同时接受 `Authorization` 与 `?token=`。
 */
export function useUploadUrl() {
  const accessStore = useAccessStore();

  /** 单个链接补 token，非上传目录原样返回 */
  function signUrl(url: string): string {
    if (!url.startsWith('/uploads/') || url.includes('token=')) return url;
    const token = accessStore.accessToken;
    if (!token) return url;
    const [path = url, hash] = url.split('#');
    const separator = path.includes('?') ? '&' : '?';
    const suffix = hash === undefined ? '' : `#${hash}`;
    return `${path}${separator}token=${encodeURIComponent(token)}${suffix}`;
  }

  /** 富文本整段补 token，只改 src / href，正文文字不动 */
  function signHtml(html: string): string {
    if (!html.includes('/uploads/')) return html;
    return html.replaceAll(
      UPLOAD_ATTR,
      (_match, prefix: string, quote: string, url: string) =>
        `${prefix}${quote}${signUrl(url)}${quote}`,
    );
  }

  return { signHtml, signUrl };
}
