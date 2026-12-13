import {
  addDays,
  compareValues,
  daysBetween,
  resolveComparisonWindow,
} from './metric-window';

describe('metric window', () => {
  it('计算同长度上一周期', () => {
    expect(
      resolveComparisonWindow('2026-03-08', '2026-03-14', 'previous_period'),
    ).toEqual({
      from: '2026-03-01',
      label: '上一周期',
      to: '2026-03-07',
    });
  });

  it('跨月计算上一周期', () => {
    expect(
      resolveComparisonWindow('2026-03-01', '2026-03-03', 'previous_period'),
    ).toEqual({
      from: '2026-02-26',
      label: '上一周期',
      to: '2026-02-28',
    });
  });

  it('去年同期保留日期，闰日收敛到 2 月 28 日', () => {
    expect(
      resolveComparisonWindow('2024-02-29', '2024-03-01', 'previous_year'),
    ).toEqual({
      from: '2023-02-28',
      label: '去年同期',
      to: '2023-03-01',
    });
  });

  it('不对比返回 null', () => {
    expect(
      resolveComparisonWindow('2026-03-01', '2026-03-02', 'none'),
    ).toBeNull();
  });

  it('日期加减与天数差', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
  });

  it('对比值缺失或为 0 时不给百分比', () => {
    expect(compareValues(10, null)).toEqual({ delta: null, deltaPct: null });
    expect(compareValues(10, 0)).toEqual({ delta: 10, deltaPct: null });
    expect(compareValues(12, 10)).toEqual({ delta: 2, deltaPct: 20 });
  });
});
