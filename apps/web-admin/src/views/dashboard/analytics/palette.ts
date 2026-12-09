/**
 * 图表统一色板。
 *
 * 取 Vben 演示页的柔和配色，冷色为主、暖色兜底，
 * 保证饼图、柱图和折线在同一页里是同一套颜色语言。
 */
const CHART_COLORS = [
  '#5ab1ef',
  '#b6a2de',
  '#67e0e3',
  '#2ec7c9',
  '#fac858',
  '#ee6666',
];

/** 主色：折线 / 柱状图的主系列颜色 */
const CHART_PRIMARY = '#5ab1ef';
/** 辅色：折线图的第二系列颜色 */
const CHART_SECONDARY = '#019680';

export { CHART_COLORS, CHART_PRIMARY, CHART_SECONDARY };
