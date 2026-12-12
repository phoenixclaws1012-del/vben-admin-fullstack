import type { Tool } from 'ai';

import type { AgentArtifact } from '@vben/contracts';

import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';
import type { AuditContext } from '../../audit/audit-context';
import type { ToolRunContext } from '../tool-context';
import type { ToolImplementation } from './search-metrics.tool';

import { Injectable } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';

import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { AgentAuditService } from '../../audit/audit.service';
import { scopeFingerprint } from '../data-scope-fingerprint';
import { policyFor } from '../data-scope-policy';
import { MetricCatalogService } from '../metric-catalog.service';
import {
  disclosureNote,
  shouldSuppressTotal,
  suppressSmallCells,
  totalDisclosureNote,
} from '../metric-disclosure';
import { buildMetricSql } from '../metric-query.builder';
import { ReadonlyQueryService } from '../readonly-query.service';

/** 单次查询最多返回的维度行数 */
const MAX_ROWS = 200;

/** 进上下文前保留的预览行数 */
const PREVIEW_ROWS = 5;

/** 披露行为写进工具描述，避免模型把被隐藏的分组当成 0 或自行补齐 */
const DISCLOSURE_HINT =
  '结果已按数据范围与披露策略过滤：涉及人数少于阈值的小样本分组会被隐藏，返回 suppressed=true 与 note，不要猜测、补齐或用总量相减推算被隐藏的数值。';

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
    private readonly audit?: AgentAuditService,
  ) {}

  build(context: ToolRunContext, description: string): Tool {
    return tool({
      description: `${description}\n${DISCLOSURE_HINT}`,
      execute: async ({ dimension, from, key, to }) => {
        if (from > to) {
          return { error: '起始日期不能晚于结束日期' };
        }
        context.emitStage('正在查询数据', this.key);
        const startedAt = Date.now();
        const metric = await this.catalog.findByKey(key);
        const minCellSize = policyFor(metric.sourceTable).minCellSize;
        const total = await this.readonlyQuery.query<{
          __subjects: number | string;
          value: number | string;
        }>(...this.sql(context, metric, from, to));
        const totalSubjects = Number(total[0]?.__subjects ?? 0);
        const totalValue = Number(total[0]?.value ?? 0);
        // 空窗口返回 0 是事实，不是小样本；只有确实有人但不够阈值才抑制
        const isEmpty = totalSubjects === 0 && totalValue === 0;
        const totalSuppressed =
          !isEmpty && shouldSuppressTotal(totalSubjects, minCellSize);
        // 总量本身涉及的人数不够时，展示总量等于披露一个小样本
        const value = totalSuppressed ? null : totalValue;
        if (value !== null) context.recordNumbers([value]);

        if (!dimension) {
          await this.auditQuery(context, metric, {
            dimension: null,
            durationMs: Date.now() - startedAt,
            from,
            rowCount: totalSuppressed ? 0 : 1,
            suppressedCount: 0,
            to,
            totalSuppressed,
          });
          return {
            from,
            key: metric.key,
            name: metric.name,
            ...(totalSuppressed
              ? { note: totalDisclosureNote(minCellSize) }
              : {}),
            rowCount: totalSuppressed ? 0 : 1,
            suppressed: totalSuppressed,
            to,
            unit: metric.unit,
            value,
          };
        }

        const grouped = await this.readonlyQuery.query<{
          __subjects: number | string;
          dimension: string;
          value: number | string;
        }>(...this.sql(context, metric, from, to, dimension));
        const counted = grouped.map((row) => ({
          dimension: String(row.dimension ?? '未知'),
          subjects: Number(row.__subjects ?? 0),
          value: Number(row.value ?? 0),
        }));
        const { rows, suppressedCount } = suppressSmallCells(
          counted,
          minCellSize,
        );
        context.recordNumbers(rows.map((row) => row.value));
        const suppressed = totalSuppressed || suppressedCount > 0;
        const note = totalSuppressed
          ? totalDisclosureNote(minCellSize)
          : disclosureNote(suppressedCount, minCellSize);

        let artifactId: string | undefined;
        let preview: Array<{ dimension: string; value: number }> | undefined;
        if (rows.length > 0) {
          const visible = rows.map((row) => ({
            dimension: row.dimension,
            value: row.value,
          }));
          artifactId = await context.saveArtifact({
            payload: {
              columns: ['dimension', 'value'],
              rows: visible,
              unit: metric.unit,
            },
            rowCount: visible.length,
            type: 'table',
          });
          preview = visible.slice(0, PREVIEW_ROWS);
          const artifact: AgentArtifact = {
            artifactId,
            columns: ['dimension', 'value'],
            preview,
            rowCount: visible.length,
            type: 'table',
          };
          context.emitArtifact(artifact);
        }

        await this.auditQuery(context, metric, {
          dimension,
          durationMs: Date.now() - startedAt,
          from,
          rowCount: rows.length,
          suppressedCount,
          to,
          totalSuppressed,
        });

        return {
          ...(artifactId && preview ? { artifactId, preview } : {}),
          dimension,
          from,
          key: metric.key,
          name: metric.name,
          ...(note ? { note } : {}),
          rowCount: rows.length,
          suppressed,
          suppressedCount,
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
   * 记录一次取数：操作人、数据范围、指标、时间窗与行数。
   *
   * 读取受数据范围约束的分析结果属于需要留痕的行为；审计失败只记 warn，
   * 不影响本次查询结果。
   *
   * @param context 运行上下文
   * @param metric 指标
   * @param input 本次取数的窗口与结果概况
   */
  private async auditQuery(
    context: ToolRunContext,
    metric: MetricDefinitionEntity,
    input: {
      dimension: null | string;
      durationMs: number;
      from: string;
      rowCount: number;
      suppressedCount: number;
      to: string;
      totalSuppressed: boolean;
    },
  ): Promise<void> {
    const auditContext: AuditContext = {
      actorId: context.user.id ?? null,
      actorName: context.user.name || context.user.username || null,
      ip: null,
      requestId: context.traceId,
    };
    await this.audit?.record({
      action: AUDIT_ACTION.MetricQuery,
      after: {
        dimension: input.dimension,
        durationMs: input.durationMs,
        from: input.from,
        rowCount: input.rowCount,
        scope: {
          all: context.scope.all,
          deptIds: context.scope.deptIds,
          selfOnly: context.scope.selfOnly,
        },
        // 范围指纹用于审计关联与缓存键，不含具体部门
        scopeKey: scopeFingerprint(context.scope),
        suppressedCount: input.suppressedCount,
        to: input.to,
        totalSuppressed: input.totalSuppressed,
      },
      context: auditContext,
      resourceId: metric.id,
      resourceKey: metric.key,
      resourceType: AUDIT_RESOURCE.Metric,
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
