import type { AgentRunEntity } from '../entities/agent-run.entity';

/** 导出 CSV 列顺序（前后端约定，不要调整） */
export const CSV_COLUMNS = [
  'runId',
  'sessionId',
  'agentKey',
  'version',
  'status',
  'startedAt',
  'finishedAt',
  'latencyMs',
  'inputTokens',
  'outputTokens',
  'cost',
  'errorCode',
] as const;

/** UTF-8 BOM，保证 Excel 打开不乱码 */
export const CSV_BOM = '﻿';

/** 行分隔符（CRLF，RFC4180） */
export const CRLF = '\r\n';

/**
 * RFC4180 字段转义：含逗号、双引号、换行或回车时用双引号包裹，
 * 内部双引号翻倍。
 *
 * @param value 原始字段值
 */
export function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

/**
 * 把一条 run 实体转成导出行字段数组，顺序与 CSV_COLUMNS 一致。
 *
 * `finishedAt` 优先取真实 `finished_at`（ISO）；为空时回退
 * `createdAt + latencyMs` 推导，两者都没有留空。`cost` 固定保留 6 位小数。
 *
 * @param row run 实体
 */
export function toExportRow(row: AgentRunEntity): string[] {
  const startedAt = row.createdAt.toISOString();
  const derivedFinishedAt =
    row.latencyMs === null
      ? ''
      : new Date(row.createdAt.getTime() + row.latencyMs).toISOString();
  const finishedAt = row.finishedAt
    ? row.finishedAt.toISOString()
    : derivedFinishedAt;
  return [
    row.id,
    row.sessionId,
    row.agentKey,
    String(row.agentVersion),
    row.status,
    startedAt,
    finishedAt,
    row.latencyMs === null ? '' : String(row.latencyMs),
    String(row.inputTokens),
    String(row.outputTokens),
    Number(row.cost ?? 0).toFixed(6),
    row.errorCode ?? '',
  ];
}

/**
 * 一条 run 实体转成 CSV 行（含转义与行尾）。
 *
 * @param row run 实体
 */
export function toRunExportCsvLine(row: AgentRunEntity): string {
  return (
    toExportRow(row)
      .map((field) => escapeCsvField(field))
      .join(',') + CRLF
  );
}

/**
 * 导出文件名：`agent-runs-YYYYMMDD-HHmm.csv`。
 *
 * @param date 文件名时间戳，默认当前时间
 */
export function formatExportFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(
    date.getDate(),
  )}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `agent-runs-${stamp}.csv`;
}
