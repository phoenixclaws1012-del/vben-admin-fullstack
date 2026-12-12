import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 运行反馈：工作台提交、运营列表与处理状态。
 */
/** 提交或更新当前用户对一条 run 的反馈 */
export function submitFeedback(data: AgentApi.FeedbackSubmitInput) {
  return requestClient.post<AgentApi.Feedback>('/agent/feedback', data);
}

/** 反馈列表，按当前用户数据范围过滤 */
export function getFeedbackList(params: AgentApi.FeedbackListParams) {
  return requestClient.get<{ items: AgentApi.Feedback[]; total: number }>(
    '/agent/feedback/list',
    { params },
  );
}

/** 反馈汇总：好评率、待处理负反馈与原因分布 */
export function getFeedbackSummary(
  params: Omit<AgentApi.FeedbackListParams, 'page' | 'pageSize'>,
) {
  return requestClient.get<AgentApi.FeedbackSummary>(
    '/agent/feedback/summary',
    {
      params,
    },
  );
}

/** 标记反馈为已处理 / 已忽略，或重新打开 */
export function updateFeedbackStatus(
  id: string,
  data: AgentApi.FeedbackStatusInput,
) {
  return requestClient.post<AgentApi.Feedback>(
    `/agent/feedback/${id}/status`,
    data,
  );
}
