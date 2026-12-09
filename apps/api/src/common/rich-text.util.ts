import sanitizeHtml from 'sanitize-html';

/**
 * 富文本正文清洗。
 *
 * 公告等正文由 Tiptap 编辑器产出，前端用 `v-html` 渲染，因此需要在写入
 * 数据库前把 HTML 收敛到编辑器真实会生成的标签与属性白名单：
 * 去掉 `<script>`、`<iframe>`、`on*` 事件、`javascript:` 链接等可执行内容，
 * 样式只保留文字颜色、背景色与对齐方式。
 *
 * 白名单需与 `@vben/plugins/tiptap` 的默认扩展保持一致，改编辑器能力时同步调整。
 */

/** 允许的内联颜色写法：十六进制、rgb(a)、hsl(a) 与具名颜色 */
const COLOR_PATTERN =
  /^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/]+\)|[a-z]+)$/i;

const ALLOWED_TAGS = [
  'a',
  'blockquote',
  'br',
  'code',
  'del',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'hr',
  'i',
  'img',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
  'ul',
];

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedAttributes: {
    a: ['href', 'rel', 'target', 'title'],
    img: ['alt', 'class', 'height', 'src', 'title', 'width'],
    mark: ['data-color', 'style'],
    p: ['style'],
    h1: ['style'],
    h2: ['style'],
    h3: ['style'],
    h4: ['style'],
    span: ['style'],
  },
  allowedClasses: {
    img: ['vben-tiptap__image'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  // 编辑器支持粘贴/上传图片，内联 base64 仅在 img 上放行
  allowedSchemesByTag: {
    img: ['http', 'https', 'data'],
  },
  allowedStyles: {
    '*': {
      'background-color': [COLOR_PATTERN],
      color: [COLOR_PATTERN],
      'text-align': [/^(?:center|justify|left|right)$/],
    },
  },
  allowedTags: ALLOWED_TAGS,
  // 未知标签直接丢弃标签本身，保留其中的文本
  disallowedTagsMode: 'discard',
  transformTags: {
    // 外链统一脱离 opener，避免被反向控制 window.opener
    a: sanitizeHtml.simpleTransform('a', {
      rel: 'noopener noreferrer',
      target: '_blank',
    }),
  },
};

/**
 * 清洗富文本 HTML，返回只含白名单标签与属性的字符串。
 *
 * @param html 原始 HTML（可能来自编辑器或直接调用接口）
 */
export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, SANITIZE_OPTIONS).trim();
}

/**
 * 富文本转纯文本，用于长度与「是否有实际内容」的判断。
 *
 * @param html 原始 HTML
 */
export function richTextToPlainText(html: string): string {
  // 块级边界与换行先转成空格，避免相邻段落文字粘在一起
  const withBreaks = html
    .replaceAll(/<br\s*\/?>/gi, ' ')
    .replaceAll(/<\/(?:blockquote|div|h[1-6]|li|p|pre|td|th)>/gi, ' ');
  return sanitizeHtml(withBreaks, { allowedAttributes: {}, allowedTags: [] })
    .replaceAll('&nbsp;', ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

/**
 * 判断清洗后的正文是否还有实际内容：文字或图片至少占一样。
 *
 * 空编辑器会产出 `<p></p>`，只按字符串长度判断会把它当成有效内容。
 *
 * @param html 已清洗的 HTML
 */
export function richTextHasContent(html: string): boolean {
  return richTextToPlainText(html).length > 0 || /<img\b/i.test(html);
}
