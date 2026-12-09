/** 运营概况核心指标 */
export interface DashboardOverviewKpi {
  /** 今日登录失败次数 */
  failedLoginsToday: number;
  /** 今日操作失败次数 */
  failedOperationsToday: number;
  /** 今日登录次数 */
  loginsToday: number;
  /** 今日新增用户 */
  newUsersToday: number;
  /** 今日操作次数 */
  operationsToday: number;
  /** 当前在线会话数 */
  onlineSessions: number;
  /** 在线用户数（按用户去重） */
  onlineUsers: number;
  /** 用户总数 */
  totalUsers: number;
}

/** 趋势数据点 */
export interface DashboardTrendPoint {
  /** 日期，格式 YYYY-MM-DD */
  date: string;
  /** 登录次数 */
  logins: number;
  /** 操作次数 */
  operations: number;
}

/** 分布数据项 */
export interface DashboardDistributionItem {
  /** 名称，例如浏览器或业务模块 */
  name: string;
  /** 数量 */
  value: number;
}

/** 最近操作记录 */
export interface DashboardRecentOperation {
  /** 操作动作：create 新增、update 修改、delete 删除、clear 清空 */
  action: string;
  /** 操作时间 */
  createTime: string;
  /** 日志主键 */
  id: string;
  /** 客户端 IP */
  ip: string;
  /** 业务模块编码 */
  module: string;
  /** 操作人姓名 */
  name: string;
  /** 状态：1 成功、0 失败 */
  status: number;
  /** 操作人账号 */
  username: string;
}

/** 系统运营概况 */
export interface DashboardOverview {
  /** 统计时间 */
  collectedAt: string;
  /** 登录浏览器分布（近 30 天） */
  browsers: DashboardDistributionItem[];
  /** 核心指标 */
  kpi: DashboardOverviewKpi;
  /** 操作模块分布（近 30 天） */
  modules: DashboardDistributionItem[];
  /** 最近操作记录 */
  recentOperations: DashboardRecentOperation[];
  /** 近 14 天登录与操作趋势 */
  trend: DashboardTrendPoint[];
}

/** 我的工作台指标 */
export interface DashboardMineKpi {
  /** 今日登录次数 */
  loginsToday: number;
  /** 今日操作次数 */
  operationsToday: number;
  /** 我的在线会话数 */
  sessions: number;
  /** 未读公告数 */
  unreadNotices: number;
}

/** 我的最近登录记录 */
export interface DashboardMineLogin {
  /** 浏览器与版本 */
  browser: string;
  /** 日志主键 */
  id: string;
  /** 客户端 IP */
  ip: string;
  /** 登录时间 */
  loginTime: string;
  /** 结果说明 */
  message: string;
  /** 操作系统 */
  os: string;
  /** 状态：1 成功、0 失败 */
  status: number;
}

/** 我的未读公告 */
export interface DashboardMineNotice {
  /** 正文 */
  content: string;
  /** 公告主键 */
  id: string;
  /** 发布时间 */
  publishedAt: string;
  /** 标题 */
  title: string;
  /** 类型：1 通知、2 公告 */
  type: number;
}

/** 我的工作台 */
export interface DashboardMine {
  /** 统计时间 */
  collectedAt: string;
  /** 个人指标 */
  kpi: DashboardMineKpi;
  /** 我的未读公告，最多 5 条 */
  notices: DashboardMineNotice[];
  /** 我的最近登录记录，最多 6 条 */
  recentLogins: DashboardMineLogin[];
  /** 我的近 14 天登录与操作趋势 */
  trend: DashboardTrendPoint[];
}
