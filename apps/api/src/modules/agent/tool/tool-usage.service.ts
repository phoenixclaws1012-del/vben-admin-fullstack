import type { AgentToolUsage, AgentToolUsageResult } from '@vben/contracts';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentSpanEntity } from '../entities/agent-span.entity';

/** 默认统计窗口：近 7 天 */
const DEFAULT_WINDOW_DAYS = 7;

/** 统计窗口上限，避免扫过长的 span 历史 */
const MAX_WINDOW_DAYS = 30;

/** 工具 span 的命名前缀：`tool:{key}` */
const TOOL_SPAN_PREFIX = 'tool:';

/** 聚合结果行 */
interface UsageRow {
  calls: number;
  failed: number;
  last_called_at: Date | null | string;
  name: string;
  p95_ms: null | number | string;
  succeeded: number;
}

/**
 * 工具运行概况。
 *
 * 不代表业务状态，只做只读聚合：数据源是 `sys_agent_span` 里
 * `type='tool'` 的节点，和运行详情同一份数据，不额外埋点、不写库。
 * 工具停用、说明改动都不影响历史统计。
 */
@Injectable()
export class AgentToolUsageService {
  constructor(
    @InjectRepository(AgentSpanEntity)
    private readonly spans: Repository<AgentSpanEntity>,
  ) {}

  /**
   * 按工具 key 聚合窗口内的调用次数、成功 / 失败与 P95 耗时。
   *
   * @param days 统计窗口天数，默认 7，限定 1–30
   */
  async summary(days = DEFAULT_WINDOW_DAYS): Promise<AgentToolUsageResult> {
    const windowDays = clampDays(days);
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

    const rows = await this.spans.query<UsageRow[]>(
      `SELECT name,
              COUNT(*)::int AS calls,
              COUNT(*) FILTER (WHERE status = 'succeeded')::int AS succeeded,
              COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
              percentile_cont(0.95) WITHIN GROUP (
                ORDER BY EXTRACT(EPOCH FROM (COALESCE(ended_at, started_at) - started_at)) * 1000
              ) AS p95_ms,
              MAX(started_at) AS last_called_at
         FROM "sys_agent_span"
        WHERE type = 'tool'
          AND started_at >= $1
        GROUP BY name`,
      [since],
    );

    const items: AgentToolUsage[] = [];
    for (const row of rows) {
      const name = String(row.name ?? '');
      // 只认 `tool:{key}`，脏命名不猜、不统计
      if (
        !name.startsWith(TOOL_SPAN_PREFIX) ||
        name.length <= TOOL_SPAN_PREFIX.length
      ) {
        continue;
      }
      items.push({
        calls: Number(row.calls ?? 0),
        failed: Number(row.failed ?? 0),
        key: name.slice(TOOL_SPAN_PREFIX.length),
        lastCalledAt: row.last_called_at
          ? new Date(row.last_called_at).toISOString()
          : null,
        p95Ms:
          row.p95_ms === null || row.p95_ms === undefined
            ? null
            : Math.round(Number(row.p95_ms)),
        succeeded: Number(row.succeeded ?? 0),
      });
    }

    items.sort((a, b) => b.calls - a.calls || a.key.localeCompare(b.key));
    return { items, windowDays };
  }
}

/** 窗口天数取整并夹在 1–30，非法值回退默认 */
function clampDays(days: number): number {
  const value = Math.trunc(Number(days));
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_WINDOW_DAYS;
  return Math.min(MAX_WINDOW_DAYS, value);
}
