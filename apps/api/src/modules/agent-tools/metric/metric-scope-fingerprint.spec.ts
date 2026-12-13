import { scopeFingerprint } from './metric-scope-fingerprint';

const base = { all: false, deptIds: ['d1', 'd2'], selfOnly: false };

describe('数据范围指纹', () => {
  it('同一范围得到稳定短指纹', () => {
    expect(scopeFingerprint(base)).toBe(scopeFingerprint({ ...base }));
    expect(scopeFingerprint(base)).toMatch(/^[\da-f]{16}$/);
  });

  it('部门顺序不影响指纹', () => {
    expect(scopeFingerprint({ ...base, deptIds: ['d2', 'd1'] })).toBe(
      scopeFingerprint(base),
    );
  });

  it('不同范围得到不同指纹', () => {
    expect(scopeFingerprint({ ...base, selfOnly: true })).not.toBe(
      scopeFingerprint(base),
    );
    expect(scopeFingerprint({ ...base, all: true })).not.toBe(
      scopeFingerprint(base),
    );
    expect(scopeFingerprint({ ...base, deptIds: ['d1'] })).not.toBe(
      scopeFingerprint(base),
    );
  });

  it('指纹不包含原始部门 id', () => {
    expect(scopeFingerprint(base)).not.toContain('d1');
  });
});
