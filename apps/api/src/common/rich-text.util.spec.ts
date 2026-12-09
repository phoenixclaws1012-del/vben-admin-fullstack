import {
  richTextHasContent,
  richTextToPlainText,
  sanitizeRichText,
} from './rich-text.util';

describe('sanitizeRichText', () => {
  it('丢弃 script/style 标签及其内容', () => {
    const html =
      '<p>正文</p><script>alert(1)</script><style>body{display:none}</style>';

    expect(sanitizeRichText(html)).toBe('<p>正文</p>');
  });

  it('去掉事件属性与不受支持的内联样式', () => {
    const html =
      '<p onclick="alert(1)" style="position:fixed;color:#ff0000">正文</p><img src="https://a.com/1.png" onerror="alert(1)">';

    const cleaned = sanitizeRichText(html);

    expect(cleaned).not.toContain('onclick');
    expect(cleaned).not.toContain('onerror');
    expect(cleaned).not.toContain('position');
    expect(cleaned).toContain('color:#ff0000');
    expect(cleaned).toContain('src="https://a.com/1.png"');
  });

  it('拦截 javascript: 等危险链接协议', () => {
    const html = '<a href="javascript:alert(1)">点我</a>';

    const cleaned = sanitizeRichText(html);

    expect(cleaned).not.toContain('javascript:');
    expect(cleaned).toContain('点我');
  });

  it('外链强制补 noopener noreferrer 并新窗口打开', () => {
    const cleaned = sanitizeRichText('<a href="https://example.com">示例</a>');

    expect(cleaned).toContain('href="https://example.com"');
    expect(cleaned).toContain('rel="noopener noreferrer"');
    expect(cleaned).toContain('target="_blank"');
  });

  it('保留编辑器产出的排版标签', () => {
    const html = [
      '<h2 style="text-align: center">标题</h2>',
      '<p><strong>加粗</strong><em>斜体</em><u>下划线</u><s>删除线</s></p>',
      '<ul><li>一项</li></ul>',
      '<blockquote>引用</blockquote>',
      '<pre><code>const a = 1;</code></pre>',
    ].join('');

    const cleaned = sanitizeRichText(html);

    expect(cleaned).toContain('text-align:center');
    expect(cleaned).toContain('<strong>加粗</strong>');
    expect(cleaned).toContain('<em>斜体</em>');
    expect(cleaned).toContain('<u>下划线</u>');
    expect(cleaned).toContain('<s>删除线</s>');
    expect(cleaned).toContain('<ul><li>一项</li></ul>');
    expect(cleaned).toContain('<blockquote>引用</blockquote>');
    expect(cleaned).toContain('<pre><code>const a = 1;</code></pre>');
  });

  it('图片只保留白名单属性与类名', () => {
    const cleaned = sanitizeRichText(
      '<img src="data:image/png;base64,AAA" class="vben-tiptap__image evil" data-x="1">',
    );

    expect(cleaned).toContain('src="data:image/png;base64,AAA"');
    expect(cleaned).toContain('class="vben-tiptap__image"');
    expect(cleaned).not.toContain('evil');
    expect(cleaned).not.toContain('data-x');
  });
});

describe('richTextToPlainText', () => {
  it('按行转换并压缩空白', () => {
    expect(richTextToPlainText('<p>第一段</p><p>第二&nbsp;段</p>')).toBe(
      '第一段 第二 段',
    );
  });
});

describe('richTextHasContent', () => {
  it('空编辑器与纯空行视为无内容', () => {
    expect(richTextHasContent('<p></p>')).toBe(false);
    expect(richTextHasContent('<p><br></p>')).toBe(false);
    expect(richTextHasContent('')).toBe(false);
  });

  it('纯图片正文视为有内容', () => {
    expect(richTextHasContent('<p><img src="https://a.com/1.png"></p>')).toBe(
      true,
    );
  });

  it('带文字视为有内容', () => {
    expect(richTextHasContent('<p>正文</p>')).toBe(true);
  });
});
