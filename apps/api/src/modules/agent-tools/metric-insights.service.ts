import type {
  AgentMetricTable,
  AgentMetricTableColumn,
  AgentMetricUsageResult,
} from '@vben/contracts';

import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { MetricDefinitionEntity } from '../agent/entities/metric-definition.entity';
import { AgentAuditService } from '../audit/audit.service';
import { policyFor, policyTables } from './data-scope-policy';
import { isSensitiveColumn } from './metric-sql.guard';
import { ReadonlyQueryService } from './readonly-query.service';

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
 * 新表仍需在 `data-scope-policy.ts` 登记并通过代码评审。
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
