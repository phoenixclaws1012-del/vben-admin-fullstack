import type {
  AgentMetricTable,
  AgentMetricTableColumn,
  AgentMetricUsageDashboard,
  AgentMetricUsageResult,
} from '@vben/contracts';

import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';
import { AgentAuditService } from '../../audit/audit.service';
import { ReadonlyQueryService } from '../readonly-query.service';
import { policyFor, policyTables } from './metric-scope-policy';
import { isSensitiveColumn } from './metric-sql.guard';

/** 已登记表的业务名；新增表时在这里补一行 */
const TABLE_LABELS: Record<string, string> = {
  sys_log: '操作日志',
  sys_login_log: '登录日志',
  sys_transfer_task: '传输任务',
  sys_user: '用户',
};

/** 指标运行概况统计窗（天） */
const USAGE_DAYS = 7;

/** information_schema 行 */
interface ColumnRow extends Record<string, unknown> {
  column_name: string;
  data_type: string;
  is_nullable: string;
  table_name: string;
}

/**
 * 指标页的只读洞察：取数表元数据与近 7 天调用量。
 *
 * 只暴露已登记范围策略的表；字段来自 information_schema，不返回样例数据。
 * 新表仍需在 `metric-scope-policy.ts` 登记并通过代码评审。
 */
@Injectable()
export class MetricInsightsService {
  constructor(
    @InjectRepository(MetricDefinitionEntity)
    private readonly metrics: Repository<MetricDefinitionEntity>,
    private readonly readonlyQuery: ReadonlyQueryService,
    private readonly audit: AgentAuditService,
  ) {}

  /**
   * 调用看板：窗口内总量、活跃指标、零调用指标、每日趋势与 Top 指标。
   *
   * @param daysInput 统计天数，只接受 7 / 14 / 30，其它值回退 7
   */
  async dashboard(
    daysInput?: number | string,
  ): Promise<AgentMetricUsageDashboard> {
    const days = normalizeDays(daysInput);
    const dates: string[] = [];
    const now = Date.now();
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      dates.push(shanghaiDate(new Date(now - offset * 24 * 60 * 60 * 1000)));
    }
    const since = new Date(`${dates[0]}T00:00:00+08:00`);
    const [rows, metrics] = await Promise.all([
      this.audit.metricQueryDaily(since),
      this.metrics.find(),
    ]);
    const dailyMap = new Map<string, number>();
    const keyTotals = new Map<string, number>();
    for (const row of rows) {
      dailyMap.set(row.date, (dailyMap.get(row.date) ?? 0) + row.count);
      keyTotals.set(row.key, (keyTotals.get(row.key) ?? 0) + row.count);
    }
    const totalQueries = [...keyTotals.values()].reduce(
      (sum, count) => sum + count,
      0,
    );
    const nameByKey = new Map(
      metrics.map((metric) => [metric.key, metric.name]),
    );
    const top = [...keyTotals.entries()]
      .map(([key, count]) => ({
        count,
        key,
        name: nameByKey.get(key) ?? key,
        share: totalQueries > 0 ? count / totalQueries : 0,
      }))
      .toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key))
      .slice(0, 5);
    const enabled = metrics.filter((metric) => metric.status === 1);
    const zeroUsage = enabled
      .filter((metric) => !keyTotals.has(metric.key))
      .map((metric) => ({
        count: 0,
        key: metric.key,
        name: metric.name,
        share: 0,
      }));
    return {
      activeMetrics: keyTotals.size,
      daily: dates.map((date) => ({ count: dailyMap.get(date) ?? 0, date })),
      days,
      enabledMetrics: enabled.length,
      since: since.toISOString(),
      top,
      totalQueries,
      until: new Date().toISOString(),
      zeroUsage: zeroUsage.slice(0, 20),
      zeroUsageMetrics: zeroUsage.length,
    };
  }

  /**
   * 已登记取数表及其字段、维度与指标引用数。
   */
  async listTables(): Promise<AgentMetricTable[]> {
    const tables = policyTables();
    let rows: ColumnRow[];
    try {
      rows = await this.readonlyQuery.query<ColumnRow>(
        `SELECT table_name, column_name, data_type, is_nullable
         FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = ANY($1::text[])
         ORDER BY table_name, ordinal_position`,
        [tables],
      );
    } catch {
      throw new InternalServerErrorException('读取取数表元数据失败');
    }

    const definitions = await this.metrics.find();
    return tables.map((table) => {
      const policy = policyFor(table);
      const columns: AgentMetricTableColumn[] = rows
        .filter(
          (row) =>
            row.table_name === table && !isSensitiveColumn(row.column_name),
        )
        .map((row) => ({
          dataType: row.data_type,
          name: row.column_name,
          nullable: row.is_nullable === 'YES',
        }));
      const tableMetrics = definitions.filter(
        (metric) => metric.sourceTable === table,
      );
      return {
        columns,
        dimensions: Object.keys(policy.dimensions),
        enabledMetricCount: tableMetrics.filter((metric) => metric.status === 1)
          .length,
        label: TABLE_LABELS[table] ?? table,
        metricCount: tableMetrics.length,
        minCellSize: policy.minCellSize,
        scope: policy.kind,
        table,
      };
    });
  }

  /**
   * 近 7 天各指标对话取数次数。
   */
  async usage(): Promise<AgentMetricUsageResult> {
    const since = new Date(Date.now() - USAGE_DAYS * 24 * 60 * 60 * 1000);
    const counts = await this.audit.countMetricQueries(since);
    return {
      items: [...counts.entries()]
        .map(([key, count]) => ({ count, key }))
        .toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
      since: since.toISOString(),
    };
  }
}

/** 只接受 7 / 14 / 30 天，避免看板查询无限拉长 */
function normalizeDays(input?: number | string): number {
  const value = Number(input);
  return value === 14 || value === 30 ? value : 7;
}

/** 按 Asia/Shanghai 输出 YYYY-MM-DD */
function shanghaiDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
  }).format(date);
}
