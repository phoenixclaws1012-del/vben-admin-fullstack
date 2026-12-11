import { describe, expect, it } from 'vitest';

import {
  buildChartOption,
  CHART_HORIZONTAL_COUNT,
  chartHeight,
  isHorizontalChart,
  longestCategoryLabel,
  truncateLabel,
} from '../model';

function spec(over: Record<string, unknown> = {}) {
  return {
    markType: 'bar' as const,
    dimension: 'dept',
    categories: ['总部'],
    measures: ['gmv'],
    series: [{ name: 'gmv', data: [1] }],
    ...over,
  };
}

describe('图表横向阈值', () => {
  it('类目少且标签短时保持纵向柱状', () => {
    expect(isHorizontalChart(spec())).toBe(false);
  });

  it('类目超过阈值转横向条形', () => {
    const categories = Array.from(
      { length: CHART_HORIZONTAL_COUNT + 1 },
      (_, i) => `部门${i}`,
    );
    expect(isHorizontalChart(spec({ categories }))).toBe(true);
  });

  it('标签过长转横向条形', () => {
    const categories = ['产品设计研发中心一部'];
    expect(isHorizontalChart(spec({ categories }))).toBe(true);
  });

  it('饼图不参与横向判定', () => {
    const categories = Array.from({ length: 20 }, (_, i) => `部门${i}`);
    expect(isHorizontalChart(spec({ markType: 'pie', categories }))).toBe(
      false,
    );
  });
});

describe('图表高度', () => {
  it('纵向柱状固定 280', () => {
    expect(chartHeight(spec())).toBe(280);
  });

  it('横向条形按类目数计算，下限 220', () => {
    const categories = Array.from({ length: 10 }, (_, i) => `部门${i}`);
    expect(chartHeight(spec({ categories }))).toBe(Math.max(220, 10 * 36));
    expect(chartHeight(spec({ categories: ['a', 'b'] }))).toBe(280);
  });

  it('饼图固定 320', () => {
    expect(chartHeight(spec({ markType: 'pie' }))).toBe(320);
  });

  it('空类目时高度兜底为纵向值', () => {
    expect(chartHeight(spec({ categories: [] }))).toBe(280);
  });
});

describe('buildChartOption', () => {
  it('纵向柱状：x 轴 category、y 轴 value', () => {
    const option = buildChartOption(spec()) as Record<string, any>;
    expect(option.xAxis.type).toBe('category');
    expect(option.yAxis.type).toBe('value');
  });

  it('横向条形：y 轴 category、x 轴 value', () => {
    const categories = Array.from({ length: 12 }, (_, i) => `部门${i}`);
    const option = buildChartOption(spec({ categories })) as Record<
      string,
      any
    >;
    expect(option.yAxis.type).toBe('category');
    expect(option.xAxis.type).toBe('value');
  });

  it('饼图 series 为饼形并带标签防重叠', () => {
    const option = buildChartOption(spec({ markType: 'pie' })) as Record<
      string,
      any
    >;
    const series = option.series[0];
    expect(series.type).toBe('pie');
    expect(series.avoidLabelOverlap).toBe(true);
  });

  it('折线序列带 smooth', () => {
    const option = buildChartOption(spec({ markType: 'line' })) as Record<
      string,
      any
    >;
    expect(option.series[0].smooth).toBe(true);
  });

  it('长标签被截断到 10 字符', () => {
    expect(truncateLabel('产品设计研发中心一部甲')).toBe(
      '产品设计研发中心一部…',
    );
    expect(truncateLabel('总部')).toBe('总部');
    expect(
      longestCategoryLabel(spec({ categories: ['产品设计部', '总部'] })),
    ).toBe(5);
  });
});
