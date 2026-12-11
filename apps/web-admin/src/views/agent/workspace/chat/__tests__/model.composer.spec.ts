import { describe, expect, it } from 'vitest';

import {
  canSend,
  COMPOSER_MAX_BYTES,
  isAllowedExt,
  isOversize,
  validateFile,
} from '../model';

const att = [{ id: 'a' }];

describe('canSend 发送可用性', () => {
  it('空文本且无附件不可发送', () => {
    expect(canSend({ attachments: [], busy: false, text: '' })).toBe(false);
  });

  it('纯空白文本且无附件不可发送', () => {
    expect(canSend({ attachments: [], busy: false, text: '   \n\t ' })).toBe(
      false,
    );
  });

  it('有文本即可发送', () => {
    expect(canSend({ attachments: [], busy: false, text: '查一下指标' })).toBe(
      true,
    );
  });

  it('仅附件也可发送', () => {
    expect(canSend({ attachments: att, busy: false, text: '' })).toBe(true);
  });

  it('生成中（busy）不可发送', () => {
    expect(canSend({ attachments: [], busy: true, text: '继续问' })).toBe(
      false,
    );
    expect(canSend({ attachments: att, busy: true, text: '' })).toBe(false);
  });

  it('移除全部附件且文本为空后回到不可发送', () => {
    expect(canSend({ attachments: [], busy: false, text: '' })).toBe(false);
  });
});

describe('输入框文件约束', () => {
  it('允许的图片 / 文档扩展名通过', () => {
    expect(isAllowedExt('png')).toBe(true);
    expect(isAllowedExt('pdf')).toBe(true);
    expect(isAllowedExt('md')).toBe(true);
  });

  it('不允许的扩展名被校验拦截', () => {
    expect(validateFile({ name: 'evil.exe', size: 1 })).toMatchObject({
      ok: false,
    });
    expect(validateFile({ name: 'x.zip', size: 1 })).toMatchObject({
      ok: false,
    });
  });

  it('大小超过 20MB 判定为超限', () => {
    expect(isOversize(COMPOSER_MAX_BYTES + 1)).toBe(true);
    expect(isOversize(COMPOSER_MAX_BYTES)).toBe(false);
  });

  it('合法大小的文档校验通过', () => {
    expect(validateFile({ name: 'kb-format.docx', size: 1047 })).toMatchObject({
      ok: true,
    });
  });
});
