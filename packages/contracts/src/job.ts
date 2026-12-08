/** 任务状态：0 停用、1 启用 */
export type JobStatus = 0 | 1;

/** 定时任务（列表口径） */
export interface JobItem {
  /** 主键 */
  id: string;
  /** 任务名称 */
  name: string;
  /** 处理器标识，白名单内 */
  handler: string;
  /** 处理器展示名 */
  handlerLabel: string;
  /** cron 表达式 */
  cron: string;
  /** 状态 */
  status: JobStatus;
  /** 备注 */
  remark: null | string;
  /** 失败重试次数 */
  retryTimes: number;
  /** 失败重试间隔（秒） */
  retryInterval: number;
  /** 最近执行时间 */
  lastRunAt: null | string;
  /** 最近执行结果：1 成功、0 失败 */
  lastStatus: null | number;
  /** 最近执行信息 */
  lastMessage: null | string;
  /** 创建时间 */
  createTime: string;
  /** 更新时间 */
  updateTime: string;
}

/** 定时任务查询 */
export interface JobListQuery {
  /** 名称关键字 */
  name?: string;
  /** 处理器 */
  handler?: string;
  /** 状态 */
  status?: JobStatus;
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 定时任务分页结果 */
export interface JobListResult {
  items: JobItem[];
  total: number;
}

/** 创建定时任务 */
export interface CreateJobInput {
  /** 任务名称 */
  name: string;
  /** 处理器标识 */
  handler: string;
  /** cron 表达式 */
  cron: string;
  /** 初始状态 */
  status?: JobStatus;
  /** 备注 */
  remark?: null | string;
  /** 失败重试次数，0-5 */
  retryTimes?: number;
  /** 失败重试间隔（秒），1-300 */
  retryInterval?: number;
}

/** 更新定时任务 */
export interface UpdateJobInput {
  /** 任务名称 */
  name?: string;
  /** 处理器标识 */
  handler?: string;
  /** cron 表达式 */
  cron?: string;
  /** 备注 */
  remark?: null | string;
  /** 失败重试次数，0-5 */
  retryTimes?: number;
  /** 失败重试间隔（秒），1-300 */
  retryInterval?: number;
}

/** 任务执行记录 */
export interface JobLogItem {
  /** 主键 */
  id: string;
  /** 任务 ID */
  jobId: string;
  /** 任务名称快照 */
  jobName: string;
  /** 处理器 */
  handler: string;
  /** 结果：1 成功、0 失败 */
  status: number;
  /** 执行信息 */
  message: null | string;
  /** 耗时（毫秒） */
  durationMs: number;
  /** 触发方式：cron / manual */
  trigger: string;
  /** 第几次尝试，从 1 开始 */
  attempt: number;
  /** 执行实例 */
  workerId: null | string;
  /** 执行时间 */
  createTime: string;
}

/** 任务执行记录查询 */
export interface JobLogListQuery {
  /** 任务 ID */
  jobId: string;
  /** 结果 */
  status?: number;
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 任务执行记录分页结果 */
export interface JobLogListResult {
  items: JobLogItem[];
  total: number;
}

/** 白名单处理器 */
export interface JobHandlerItem {
  /** 处理器标识 */
  key: string;
  /** 展示名 */
  label: string;
  /** 说明 */
  description: string;
}
