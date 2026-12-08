import type { AuthUser } from '../../common/current-user.decorator';

/** 异步任务载荷：保存操作人快照与导出筛选条件 */
export interface TransferTaskPayload {
  /** 操作人快照，worker 重放时用于数据权限 */
  operator: AuthUser;
  /** 导出筛选条件 */
  query?: Record<string, unknown>;
  /** 导出请求 IP，仅日志类导出记录操作日志时使用 */
  ip?: string;
}
