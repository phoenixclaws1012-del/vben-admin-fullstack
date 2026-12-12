import type { AgentFeedbackListQuery } from '@vben/contracts';

/** 反馈服务内部筛选条件；分页字段可选，列表与汇总共用 */
export interface AgentFeedbackFilter extends AgentFeedbackListQuery {
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}
