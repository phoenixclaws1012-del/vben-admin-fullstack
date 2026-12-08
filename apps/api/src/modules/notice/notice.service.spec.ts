import { isNoticeVisible } from './notice.service';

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
