/** 缓存分组 */
export interface CacheGroup {
  /** 分组键，清理时使用 */
  key: string;
  /** 键前缀 */
  prefix: string;
  /** 当前键数量 */
  count: number;
  /** 是否允许在此页清理 */
  clearable: boolean;
  /** 少量样例键，便于确认分组是否正确 */
  samples: string[];
}

/** 缓存分组概览 */
export interface CacheGroupsResult {
  groups: CacheGroup[];
  /** 扫描到的键总数 */
  totalKeys: number;
  /** 扫描时间 */
  scannedAt: string;
}

/** 清理缓存结果 */
export interface ClearCacheResult {
  /** 分组键 */
  group: string;
  /** 实际删除的键数量 */
  cleared: number;
}
