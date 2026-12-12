import { describe, expect, it } from 'vitest';

import {
  FEEDBACK_REASON_LABELS,
  FEEDBACK_STATUS_META,
  formatUpRate,
} from '../modules/feedback-meta';

describe('feedbackMeta', () => {
  it('负反馈原因有完整中文文案', () => {
    expect(FEEDBACK_REASON_LABELS.wrong_answer).toBe('答案不对');
    expect(FEEDBACK_REASON_LABELS.wrong_tool).toBe('用错工具');
    expect(FEEDBACK_REASON_LABELS.bad_citation).toBe('引用不准');
  });

  it('处理状态区分待处理、已处理与已忽略', () => {
    expect(FEEDBACK_STATUS_META.open.label).toBe('待处理');
    expect(FEEDBACK_STATUS_META.resolved.label).toBe('已处理');
    expect(FEEDBACK_STATUS_META.dismissed.label).toBe('已忽略');
  });

  it('没有反馈时好评率显示破折号，不用 0% 误导', () => {
    expect(formatUpRate(null)).toBe('—');
    expect(formatUpRate(undefined)).toBe('—');
    expect(formatUpRate(0)).toBe('0%');
    expect(formatUpRate(0.7)).toBe('70%');
  });
});
