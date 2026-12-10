import { sanitizeExpand } from './knowledge-query-expand.service';

describe('sanitizeExpand', () => {
  it('取第一行并去掉前缀和引号', () => {
    expect(
      sanitizeExpand('改写后：“延期交付 违约金 赔偿标准”\n说明：……', '赔多少'),
    ).toBe('延期交付 违约金 赔偿标准');
  });

  it('和原句只差标点时视为没改写', () => {
    expect(
      sanitizeExpand('供应商延期交付要赔多少', '供应商延期交付要赔多少？'),
    ).toBeNull();
  });

  it('空输出返回 null', () => {
    expect(sanitizeExpand('   \n  ', '随便问问')).toBeNull();
    expect(sanitizeExpand('', '随便问问')).toBeNull();
  });

  it('超长输出截断到 60 字', () => {
    const text = sanitizeExpand('甲'.repeat(200), '乙');
    expect(text).toHaveLength(60);
  });
});
