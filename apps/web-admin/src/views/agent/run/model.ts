import type { Dayjs } from 'dayjs';

import type { AgentApi } from '#/api/agent';

import { createDateRangeCodec } from '#/utils/date-range-codec';

/**
 * 运行记录页的查询与展示逻辑。
 *
 * 筛选条件、列表、汇总共用同一组参数，保证「汇总口径 = 列表口径」。
 */

/** 页面筛选条件 */
export interface RunFilters {
  agentKey?: string;
  failedSpanOnly?: boolean;
  range?: [Dayjs, Dayjs] | null;
  status?: AgentApi.Run['status'];
}

/** 汇总卡片的展示结构 */
export interface SummaryCard {
  label: string;
  tip: string;
  value: number | string;
}

/** 复用日期区间编解码：Dayjs 区间转 ISO 闭区间 startTime / endTime */
const rangeCodec = createDateRangeCodec<{ timeRange?: [Dayjs, Dayjs] }>()({
  endField: 'endTime',
  rangeField: 'timeRange',
  startField: 'startTime',
  withTime: false,
});

/**
 * 构造列表 / 汇总共用的查询条件。
 *
 * @param filters 页面筛选条件
 */
export function buildRunQuery(
  filters: RunFilters,
): Omit<AgentApi.RunListParams, 'page' | 'pageSize'> {
  const { endTime, startTime } = rangeCodec.encode({
    timeRange: filters.range ?? undefined,
  });
  return {
    agentKey: filters.agentKey || undefined,
    endTime,
    failedSpanOnly: filters.failedSpanOnly || undefined,
    startTime,
    status: filters.status,
  };
}

/**
 * 拼接分页参数。
 *
 * @param filters 页面筛选条件
 * @param page 当前页与页大小
 */
export function buildRunParams(
  filters: RunFilters,
  page: { currentPage: number; pageSize: number },
): AgentApi.RunListParams {
  return {
    ...buildRunQuery(filters),
    page: page.currentPage,
    pageSize: page.pageSize,
  };
}

/**
 * 定义列表转 Agent 下拉选项：同一 key 只保留一个版本。
 *
 * @param definitions 定义列表
 */
export function toAgentOptions(
  definitions: AgentApi.Definition[],
): { label: string; value: string }[] {
  const seen = new Set<string>();
  return definitions
    .filter((item) => {
      if (seen.has(item.key)) return false;
      seen.add(item.key);
      return true;
    })
    .map((item) => ({
      label: `${item.name}（${item.key}）`,
      value: item.key,
    }));
}

/**
 * 时间格式化为本地中文格式；空值显示破折号。
 *
 * @param value ISO 时间串
 */
export function formatTime(value: string): string {
  return value
    ? new Date(value).toLocaleString('zh-CN', { hour12: false })
    : '—';
}

/**
 * 比率转百分比，保留一位小数。
 *
 * @param rate 0–1 的比率
 */
export function formatRate(rate: null | number | undefined): string {
  if (rate === null || rate === undefined) return '—';
  return `${(rate * 100).toFixed(1)}%`;
}

/**
 * 短 ID：列表 / 提示里展示前 8 位即可。
 *
 * @param id 完整 ID
 */
export function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

/**
 * 从错误里取可读线索；HTTP 错误已由拦截器统一弹出，这里只兜底非 HTTP 异常。
 *
 * @param error 任意异常
 */
export function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * 汇总卡片：数值与口径提示都从这里出，模板只负责渲染。
 *
 * @param summary 汇总结果；null 时全部显示破折号
 */
export function buildSummaryCards(
  summary: AgentApi.RunSummary | null,
): SummaryCard[] {
  return [
    {
      label: '总数',
      tip: '当前筛选范围内的运行记录总数',
      value: summary ? summary.total : '—',
    },
    {
      label: '成功率',
      tip: '成功率 = 成功 /（成功 + 失败）；进行中、已停止不计入分母，无已结束记录时为空',
      value: formatRate(summary?.successRate),
    },
    {
      label: '平均耗时',
      tip: '仅统计有耗时的记录；无数据时为空',
      value:
        summary &&
        summary.avgLatencyMs !== null &&
        summary.avgLatencyMs !== undefined
          ? `${summary.avgLatencyMs} ms`
          : '—',
    },
    {
      label: '总成本',
      tip: '当前筛选范围内成本求和（元）',
      value: summary ? `¥${summary.totalCost.toFixed(4)}` : '—',
    },
    {
      label: '输入 token',
      tip: '当前筛选范围内输入 token 合计',
      value: summary ? summary.inputTokens : '—',
    },
    {
      label: '输出 token',
      tip: '当前筛选范围内输出 token 合计',
      value: summary ? summary.outputTokens : '—',
    },
  ];
}
