import type { PageQuery, Status } from './common';

/**
 * 操作日志契约。
 */

/** 日志所属模块 */
export type LogModule =
  | 'auth'
  | 'dept'
  | 'dict'
  | 'log'
  | 'menu'
  | 'profile'
  | 'role'
  | 'user';

/** 日志动作 */
export type LogAction = 'clear' | 'create' | 'delete' | 'export' | 'update';

/** 操作日志 */
export interface OperationLog {
  /** 日志 ID */
  id: string;
  /** 操作动作 */
  action: LogAction;
  /** 操作时间，ISO 字符串 */
  createTime: string;
  /** 耗时（毫秒） */
  durationMs: number;
  /** 错误信息，成功时为 null */
  errorMessage: null | string;
  /** HTTP 状态码 */
  httpStatus: number;
  /** 客户端 IP */
  ip: null | string;
  /** IP 归属地，如“中国 福建省 厦门市”，本地/内网地址返回本机/内网 */
  ipLocation?: string;
  /** HTTP 方法 */
  method: string;
  /** 所属模块 */
  module: LogModule;
  /** 操作人姓名 */
  name: null | string;
  /** 请求参数（已脱敏） */
  params: null | Record<string, any>;
  /** 请求路径 */
  path: string;
  /** 状态：1 成功、0 失败 */
  status: Status;
  /** 操作人 ID */
  userId: null | string;
  /** 操作人账号 */
  username: null | string;
}

/** 操作日志列表查询参数 */
export interface LogListQuery extends PageQuery {
  /** 操作动作 */
  action?: LogAction;
  /** 结束时间，ISO 字符串 */
  endTime?: string;
  /** 所属模块 */
  module?: LogModule;
  /** 开始时间，ISO 字符串 */
  startTime?: string;
  /** 状态 */
  status?: '0' | '1';
  /** 操作人账号，模糊匹配 */
  username?: string;
}
