import type { AgentFeedbackStatus } from '@vben/contracts';

/** 负反馈原因文案，运营列表、详情与转评测共用 */
export const FEEDBACK_REASON_LABELS: Record<string, string> = {
  bad_citation: '引用不准',
  missing_data: '数据缺失',
  other: '其他',
  too_slow: '响应太慢',
  wrong_answer: '答案不对',
  wrong_tool: '用错工具',
};

/** 处理状态文案与颜色 */
export const FEEDBACK_STATUS_META: Record<
  AgentFeedbackStatus,
  { color: string; label: string }
> = {
  dismissed: { color: 'default', label: '已忽略' },
  open: { color: 'orange', label: '待处理' },
  resolved: { color: 'green', label: '已处理' },
};

/** 好评率展示：没有反馈时用破折号，避免显示 0% 误导 */
export function formatUpRate(rate: null | number | undefined): string {
  return rate === null || rate === undefined
    ? '—'
    : `${Math.round(rate * 100)}%`;
}
