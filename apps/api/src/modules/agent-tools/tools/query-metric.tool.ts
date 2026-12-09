import type { Tool } from 'ai';

import type { AgentArtifact } from '@vben/contracts';

import type { MetricCatalogService } from '../metric-catalog.service';
import type { ReadonlyQueryService } from '../readonly-query.service';
import type { ToolRunContext } from '../tool-context';
import type { ToolImplementation } from './search-metrics.tool';

import { Injectable } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';

import { buildMetricSql } from '../metric-query.builder';

/** 单次查询最多返回的维度行数 */
const MAX_ROWS = 200;

/** 进上下文前保留的预览行数 */
const PREVIEW_ROWS = 5;

/**
 * 查询指标数值。
 *
 * 只接受指标 key、日期与维度，SQL 由目录与数据范围拼出来；
 * 结果超过预览行数时落 artifact，上下文只放句柄与摘要。
 */
@Injectable()
export class QueryMetricTool implements ToolImplementation {
  key = 'query_metric';

  constructor(
    private readonly catalog: MetricCatalogService,
    private readonly readonlyQuery: ReadonlyQueryService,
  ) {}

  build(context: ToolRunContext, description: string): Tool {
    return tool({
      description,
      execute: async ({ dimension, from, key, to }) => {
        if (from > to) {
          return { error: '起始日期不能晚于结束日期' };
        }
        context.emitStage('正在查询数据', this.key);
        const metric = await this.catalog.findByKey(key);
        const total = await this.readonlyQuery.query<{
          value: number | string;
        }>(...this.sql(context, metric, from, to));
        const value = Number(total[0]?.value ?? 0);
        context.recordNumbers([value]);

        if (!dimension) {
          return {
            from,
            key: metric.key,
            name: metric.name,
            rowCount: 1,
            to,
            unit: metric.unit,
            value,
          };
        }

        const grouped = await this.readonlyQuery.query<{
          dimension: string;
          value: number | string;
        }>(...this.sql(context, metric, from, to, dimension));
        const rows = grouped.map((row) => ({
          dimension: String(row.dimension ?? '未知'),
          value: Number(row.value ?? 0),
        }));
        context.recordNumbers(rows.map((row) => row.value));
        const artifactId = await context.saveArtifact({
          payload: {
            columns: ['dimension', 'value'],
            rows,
            unit: metric.unit,
          },
          rowCount: rows.length,
          type: 'table',
        });
        const artifact: AgentArtifact = {
          artifactId,
          columns: ['dimension', 'value'],
          preview: rows.slice(0, PREVIEW_ROWS).map((row) => ({
            dimension: row.dimension,
            value: row.value,
          })),
          rowCount: rows.length,
          type: 'table',
        };
        context.emitArtifact(artifact);

        return {
          artifactId,
          dimension,
          from,
          key: metric.key,
          name: metric.name,
          preview: artifact.preview,
          rowCount: rows.length,
          to,
          unit: metric.unit,
          value,
        };
      },
      inputSchema: z.object({
        dimension: z
          .string()
          .optional()
          .describe('分组维度，例如 dept_id；不传则只返回总数'),
        from: z.string().describe('起始日期，格式 YYYY-MM-DD'),
        key: z.string().min(1).describe('指标 key'),
        to: z.string().describe('结束日期，格式 YYYY-MM-DD'),
      }),
    });
  }

  /**
   * 组装 SQL 与参数。
   *
   * @param context 运行上下文
   * @param metric 指标
   * @param from 起始日期
   * @param to 结束日期
   * @param dimension 维度
   */
  private sql(
    context: ToolRunContext,
    metric: Parameters<typeof buildMetricSql>[0]['metric'],
    from: string,
    to: string,
    dimension?: string,
  ): [string, unknown[]] {
    const built = buildMetricSql({
      dimension,
      from,
      limit: MAX_ROWS,
      metric,
      scope: context.scope,
      timeZone: context.timeZone,
      to,
    });
    return [built.sql, built.params];
  }
}
