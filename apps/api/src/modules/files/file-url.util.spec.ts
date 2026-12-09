import { extractFileUrls, normalizeFileUrl } from './file-url.util';

describe('fileUrl', () => {
  it('归一化站内绝对地址、查询串与锚点', () => {
    expect(
      normalizeFileUrl('https://example.com/uploads/2026/12/a.png?x=1#top'),
    ).toBe('/uploads/2026/12/a.png');
    expect(normalizeFileUrl('/uploads/2026/12/a.png')).toBe(
      '/uploads/2026/12/a.png',
    );
    expect(normalizeFileUrl('https://cdn.example.com/a.png')).toBe('');
    expect(normalizeFileUrl(null)).toBe('');
  });

  it('提取正文图片并去重，忽略外链与非图片标签', () => {
    const html = [
      '<p>正文</p>',
      '<img src="https://a.com/uploads/1.png">',
      '<img src="/uploads/1.png">',
      '<img src="https://cdn.example.com/2.png">',
      '<a href="/uploads/3.png">附件</a>',
    ].join('');
    expect(extractFileUrls(html)).toEqual(['/uploads/1.png']);
    expect(extractFileUrls(undefined)).toEqual([]);
  });
});
