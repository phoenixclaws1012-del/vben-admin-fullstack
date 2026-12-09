import { BadRequestException } from '@nestjs/common';

import { isNoticeVisible, NoticeService } from './notice.service';

/** 部门树：总部 → 研发中心 → 前端组，另有产品设计部 */
const parents = new Map<string, null | string>([
  ['design', 'hq'],
  ['fe', 'rd'],
  ['hq', null],
  ['rd', 'hq'],
]);

describe('isNoticeVisible', () => {
  it('未指定部门时全员可见', () => {
    expect(
      isNoticeVisible({ deptId: null, includeChild: false }, 'fe', parents),
    ).toBe(true);
  });

  it('指定部门但不含下级时只对同部门可见', () => {
    const notice = { deptId: 'rd', includeChild: false };
    expect(isNoticeVisible(notice, 'rd', parents)).toBe(true);
    expect(isNoticeVisible(notice, 'fe', parents)).toBe(false);
    expect(isNoticeVisible(notice, 'hq', parents)).toBe(false);
  });

  it('含下级时对整棵子树可见', () => {
    const notice = { deptId: 'rd', includeChild: true };
    expect(isNoticeVisible(notice, 'rd', parents)).toBe(true);
    expect(isNoticeVisible(notice, 'fe', parents)).toBe(true);
    expect(isNoticeVisible(notice, 'design', parents)).toBe(false);
  });

  it('用户没有部门时只能看到全员通知', () => {
    expect(
      isNoticeVisible({ deptId: 'rd', includeChild: true }, null, parents),
    ).toBe(false);
  });
});

describe('noticeService 正文清洗', () => {
  /** 只关心 create/save 的仓储替身 */
  function createService() {
    const notices = {
      create: jest.fn((value: Record<string, any>) => value),
      save: jest.fn(async (value: Record<string, any>) => ({
        ...value,
        id: 'notice-1',
      })),
    };
    const files = {
      syncContentReferences: jest.fn(async () => {}),
    };
    const service = new NoticeService(
      notices as any,
      {} as any,
      {} as any,
      files as any,
    );
    return { files, notices, service };
  }

  it('创建时剔除脚本，保留排版标签', async () => {
    const { notices, service } = createService();

    await service.create({
      content: '<p onclick="alert(1)">正文</p><script>alert(1)</script>',
      title: '标题',
    });

    expect(notices.create).toHaveBeenCalledWith(
      expect.objectContaining({ content: '<p>正文</p>' }),
    );
  });

  it('正文清洗后没有实际内容时拒绝创建', async () => {
    const { notices, service } = createService();

    await expect(
      service.create({
        content: '<script>alert(1)</script>',
        title: '标题',
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(notices.save).not.toHaveBeenCalled();
  });
});
