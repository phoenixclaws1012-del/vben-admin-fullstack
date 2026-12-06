/**
 * 通用响应与分页结构。
 */

/** 统一响应包装 */
export interface ResponseEnvelope<T = unknown> {
  /** 业务状态码，0 表示成功 */
  code: number;
  /** 业务数据 */
  data: T;
  /** 错误信息，成功时为 null */
  error: null | string;
  /** 提示信息 */
  message: string;
  /** 错误明细：校验错误数组或数据库错误上下文，成功时不返回 */
  details?: unknown;
  /** 请求 ID，用于对照服务端日志，成功时不返回 */
  requestId?: string;
}

/** 分页结果 */
export interface PageResult<T> {
  /** 当前页数据 */
  items: T[];
  /** 总条数 */
  total: number;
}

/** 通用分页查询参数 */
export interface PageQuery {
  /** 当前页码，从 1 开始 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 启用状态：1 启用、0 禁用 */
export type Status = 0 | 1;

/** 性别：0 未知、1 男、2 女 */
export type Gender = 0 | 1 | 2;
