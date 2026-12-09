/** 在线会话（列表展示口径） */
export interface OnlineSession {
  /** 会话 ID */
  sid: string;
  /** 用户 ID */
  userId: string;
  /** 登录账号 */
  username: string;
  /** 姓名 */
  name: string;
  /** 部门 ID */
  deptId: string;
  /** 部门名称 */
  deptName: string;
  /** 客户端 IP */
  ip: string;
  /** 浏览器 */
  browser: string;
  /** 操作系统 */
  os: string;
  /** 原始 UA */
  userAgent: string;
  /** 登录时间 */
  loginTime: string;
  /** 最后活跃时间 */
  lastActiveAt: string;
}

/** 在线用户查询条件 */
export interface OnlineListQuery {
  /** 登录账号，模糊匹配 */
  username?: string;
  /** 部门 ID，包含下级部门 */
  deptId?: string;
  /** IP，模糊匹配 */
  ip?: string;
  /** 登录时间下界 */
  startTime?: string;
  /** 登录时间上界 */
  endTime?: string;
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 在线用户分页结果 */
export interface OnlineListResult {
  items: OnlineSession[];
  total: number;
}
