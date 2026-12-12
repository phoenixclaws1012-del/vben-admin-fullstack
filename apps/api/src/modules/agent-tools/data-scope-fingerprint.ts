import { createHash } from 'node:crypto';

/** 计算指纹所需的最小范围结构 */
export interface ScopeLike {
  /** 全域 */
  all: boolean;
  /** 部门范围 */
  deptIds: string[];
  /** 仅本人 */
  selfOnly: boolean;
}

/**
 * 数据范围的稳定指纹。
 *
 * 部门顺序不影响结果，同一范围在任何实例上得到同一个短哈希；
 * 用于审计记录关联和缓存键，不暴露具体部门 ID。
 *
 * @param scope 当前取数范围
 */
export function scopeFingerprint(scope: ScopeLike): string {
  const canonical = JSON.stringify({
    all: scope.all,
    deptIds: [...scope.deptIds].toSorted((a, b) => a.localeCompare(b)),
    selfOnly: scope.selfOnly,
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}
