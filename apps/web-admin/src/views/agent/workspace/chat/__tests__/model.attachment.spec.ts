import { describe, expect, it } from 'vitest';

import {
  extensionOf,
  formatSize,
  isAllowedExt,
  normalizeParts,
  validateFile,
} from '../model';

describe('formatSize', () => {
  it('不足 1MB 用 KB 展示（四舍五入到 KB）', () => {
    expect(formatSize(100)).toBe('1 KB');
    expect(formatSize(1500)).toBe('1 KB');
    expect(formatSize(2000)).toBe('2 KB');
  });

  it('达到 1MB 用 MB 展示，保留一位小数', () => {
    expect(formatSize(2 * 1024 * 1024)).toBe('2.0 MB');
    expect(formatSize(1536 * 1024)).toBe('1.5 MB');
  });

  it('0 或非法值兜底为 1 KB，不产生负数', () => {
    expect(formatSize(0)).toBe('1 KB');
    expect(formatSize(Number.NaN)).toBe('1 KB');
    expect(formatSize(-10)).toBe('1 KB');
  });
});

describe('附件类型校验', () => {
  it('图片与常见文档扩展名都在允许列表内', () => {
    expect(isAllowedExt('png')).toBe(true);
    expect(isAllowedExt('jpg')).toBe(true);
    expect(isAllowedExt('pdf')).toBe(true);
    expect(isAllowedExt('docx')).toBe(true);
    expect(isAllowedExt('txt')).toBe(true);
  });

  it('不支持的扩展名被拒绝并给出可读原因', () => {
    const result = validateFile({ name: 'secret.exe', size: 100 });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('不支持的文件类型');
  });

  it('超过 20MB 被拒绝', () => {
    const big = 21 * 1024 * 1024;
    const result = validateFile({ name: 'big.pdf', size: big });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('超过');
  });

  it('extensionOf 取小写扩展名', () => {
    expect(extensionOf('KB-format.PDF')).toBe('pdf');
    expect(extensionOf('noext')).toBe('');
  });

  it('归一化保留附件元信息（id / 名 / 大小）', () => {
    const meta = {
      ext: 'docx',
      id: 'att-2',
      kind: 'document' as const,
      mime: 'application/vnd',
      name: 'kb-format.docx',
      size: 1047,
      url: '/uploads/y.docx',
    };
    const blocks = normalizeParts([{ data: meta, type: 'attachment' }]);
    expect(blocks[0]).toMatchObject({ kind: 'attachment', meta });
  });
});
