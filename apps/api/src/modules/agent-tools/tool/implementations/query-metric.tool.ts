import type { StructuredToolInterface } from '@langchain/core/tools';

import type {
  AgentArtifact,
  MetricComparison,
  MetricComparisonResult,
  MetricGrain,
} from '@vben/contracts';

import type { MetricDefinitionEntity } from '../../../agent/entities/metric-definition.entity';
import type { AuditContext } from '../../../audit/audit-context';
import type { ToolRunContext } from '../context';
import type { ToolImplementation } from '../types';

import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../../audit/audit-actions';
import { AgentAuditService } from '../../../audit/audit.service';
import { MetricCatalogService } from '../../metric/metric-catalog.service';
import {
  disclosureNote,
  shouldSuppressTotal,
  suppressSmallCells,
  totalDisclosureNote,
} from '../../metric/metric-disclosure';
import { buildMetricSql } from '../../metric/metric-query.builder';
import { scopeFingerprint } from '../../metric/metric-scope-fingerprint';
import { policyFor } from '../../metric/metric-scope-policy';
import {
  compareValues,
  resolveComparisonWindow,
} from '../../metric/metric-window';
import { ReadonlyQueryService } from '../../readonly-query.service';
import { defineTool } from '../define-tool';

/** 单次查询最多返回的维度行数 */
const MAX_ROWS = 200;

/** 进上下文前保留的预览行数 */
const PREVIEW_ROWS = 5;

/** 合法的粒度与对比枚举 */
const GRAINS = new Set<MetricGrain>(['day', 'month', 'week']);
const COMPARISONS = new Set<MetricComparison>([
  'none',
  'previous_period',
  'previous_year',
]);

/** 披露行为写进工具描述，避免模型把被隐藏的分组当成 0 或自行补齐 */
const DISCLOSURE_HINT =
  '结果已按数据范围与披露策略过滤：涉及人数少于阈值的小样本分组会被隐藏，返回 suppressed=true 与 note，不要猜测、补齐或用总量相减推算被隐藏的数值。周期对比只支持不分组的总量。';

/** 指标行 */
interface MetricRow extends Record<string, unknown> {
  __subjects: number | string;
  bucket?: string;
  dimension?: string;
  value: number | string;
}

/**
 * 查询指标数值。
 *
 * 只接受指标 key、日期、维度、时间粒度与对比方式，SQL 由目录与数据范围
 * 拼出来；结果超过预览行数时落 artifact，上下文只放句柄与摘要。
 */
@Injectable()
export class QueryMetricTool implements ToolImplementation {
  key = 'query_metric';

  constructor(
    private readonly catalog: MetricCatalogService,
    private readonly readonlyQuery: ReadonlyQueryService,
    private readonly audit?: AgentAuditService,
  ) {}

  build(context: ToolRunContext, description: string): StructuredToolInterface {
    return defineTool({
      description: `${description}\n${DISCLOSURE_HINT}`,
      execute: async ({ comparison, dimension, from, grain, key, to }) => {
        if (from > to) {
          return { error: '起始日期不能晚于结束日期' };
        }
        const normalizedGrain = String(grain ?? '').trim() as '' | MetricGrain;
        if (normalizedGrain && !GRAINS.has(normalizedGrain)) {
          return { error: `不支持的时间粒度：${normalizedGrain}` };
        }
        const normalizedComparison = String(
          comparison ?? 'none',
        ).trim() as MetricComparison;
        if (!COMPARISONS.has(normalizedComparison)) {
          return { error: `不支持的对比方式：${normalizedComparison}` };
        }
        if (normalizedGrain && dimension) {
          return { error: '时间粒度与分组维度不能同时使用' };
        }
        if (normalizedComparison !== 'none' && (dimension || normalizedGrain)) {
          return { error: '周期对比只支持不分组的总量查询' };
        }

        context.emitStage('正在查询数据', this.key);
        const startedAt = Date.now();
        const metric = await this.catalog.findByKey(key);
        const minCellSize = policyFor(metric.sourceTable).minCellSize;

        if (normalizedGrain) {
          return this.runSeries(
            context,
            metric,
            from,
            to,
            normalizedGrain,
            minCellSize,
            startedAt,
          );
        }

        const total = await this.readonlyQuery.query<MetricRow>(
          ...this.sql(context, metric, from, to),
        );
        const totalSubjects = Number(total[0]?.__subjects ?? 0);
        const totalValue = Number(total[0]?.value ?? 0);
        // 空窗口返回 0 是事实，不是小样本；只有确实有人但不够阈值才抑制
        const isEmpty = totalSubjects === 0 && totalValue === 0;
        const totalSuppressed =
          !isEmpty && shouldSuppressTotal(totalSubjects, minCellSize);
        // 总量本身涉及的人数不够时，展示总量等于披露一个小样本
        const value = totalSuppressed ? null : totalValue;
        if (value !== null) context.recordNumbers([value]);

        const comparisonResult =
          normalizedComparison === 'none'
            ? undefined
            : await this.buildComparison(
                context,
                metric,
                from,
                to,
                normalizedComparison,
                value,
                minCellSize,
              );

        if (!dimension) {
          await this.auditQuery(context, metric, {
            comparison: normalizedComparison,
            dimension: null,
            durationMs: Date.now() - startedAt,
            from,
            grain: null,
            rowCount: totalSuppressed ? 0 : 1,
            suppressedCount: 0,
            to,
            totalSuppressed,
          });
          return {
            ...(comparisonResult ? { comparison: comparisonResult } : {}),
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

        const grouped = await this.readonlyQuery.query<MetricRow>(
          ...this.sql(context, metric, from, to, undefined, dimension),
        );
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
          comparison: normalizedComparison,
          dimension,
          durationMs: Date.now() - startedAt,
          from,
          grain: null,
          rowCount: rows.length,
          suppressedCount,
          to,
          totalSuppressed,
        });

        return {
          ...(artifactId && preview ? { artifactId, preview } : {}),
          ...(comparisonResult ? { comparison: comparisonResult } : {}),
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
      name: this.key,
      schema: z.object({
        comparison: z
          .enum(['none', 'previous_period', 'previous_year'])
          .optional()
          .describe('周期对比：不对比 / 上一周期 / 去年同期；仅总量可用'),
        dimension: z
          .string()
          .optional()
          .describe('分组维度，例如 dept_id；与 grain 互斥'),
        from: z.string().describe('起始日期，格式 YYYY-MM-DD'),
        grain: z
          .enum(['day', 'month', 'week'])
          .optional()
          .describe('时间粒度：按日 / 按周 / 按月；与 dimension 互斥'),
        key: z.string().min(1).describe('指标 key'),
        to: z.string().describe('结束日期，格式 YYYY-MM-DD'),
      }),
    });
  }

  /**
   * 记录一次取数：操作人、数据范围、指标、时间窗与行数。
   *
   * @param context 运行上下文
   * @param metric 指标
   * @param input 本次取数的窗口与结果概况
   */
  private async auditQuery(
    context: ToolRunContext,
    metric: MetricDefinitionEntity,
    input: {
      comparison: string;
      dimension: null | string;
      durationMs: number;
      from: string;
      grain: null | string;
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
        comparison: input.comparison,
        dimension: input.dimension,
        durationMs: input.durationMs,
        from: input.from,
        grain: input.grain,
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
   * 查询对比窗口；对比窗口同样走小样本抑制，避免用差值反推。
   *
   * @param context 运行上下文
   * @param metric 指标
   * @param from 当前起始日
   * @param to 当前结束日
   * @param comparison 对比方式
   * @param currentValue 当前值；被抑制时为 null
   * @param minCellSize 披露阈值
   */
  private async buildComparison(
    context: ToolRunContext,
    metric: MetricDefinitionEntity,
    from: string,
    to: string,
    comparison: MetricComparison,
    currentValue: null | number,
    minCellSize: number,
  ): Promise<MetricComparisonResult | undefined> {
    const window = resolveComparisonWindow(from, to, comparison);
    if (!window) return undefined;
    const previous = await this.readonlyQuery.query<MetricRow>(
      ...this.sql(context, metric, window.from, window.to),
    );
    const subjects = Number(previous[0]?.__subjects ?? 0);
    const raw = Number(previous[0]?.value ?? 0);
    const empty = subjects === 0 && raw === 0;
    const suppressed = !empty && shouldSuppressTotal(subjects, minCellSize);
    const previousValue = suppressed ? null : raw;
    return {
      ...compareValues(currentValue, previousValue),
      from: window.from,
      label: window.label,
      previousValue,
      suppressed,
      to: window.to,
    };
  }

  /**
   * 时间序列：按日 / 周 / 月分桶，逐桶做披露抑制。
   *
   * @param context 运行上下文
   * @param metric 指标
   * @param from 起始日期
   * @param to 结束日期
   * @param grain 粒度
   * @param minCellSize 披露阈值
   * @param startedAt 开始时间
   */
  private async runSeries(
    context: ToolRunContext,
    metric: MetricDefinitionEntity,
    from: string,
    to: string,
    grain: MetricGrain,
    minCellSize: number,
    startedAt: number,
  ) {
    const result = await this.readonlyQuery.query<MetricRow>(
      ...this.sql(context, metric, from, to, grain),
    );
    const counted = result.map((row) => ({
      bucket: String(row.bucket ?? ''),
      subjects: Number(row.__subjects ?? 0),
      value: Number(row.value ?? 0),
    }));
    const { rows, suppressedCount } = suppressSmallCells(counted, minCellSize);
    const visible = rows.map((row) => ({
      bucket: row.bucket,
      value: row.value,
    }));
    context.recordNumbers(visible.map((row) => row.value));

    let artifactId: string | undefined;
    let preview: Array<{ bucket: string; value: number }> | undefined;
    if (visible.length > 0) {
      artifactId = await context.saveArtifact({
        payload: {
          columns: ['bucket', 'value'],
          rows: visible,
          unit: metric.unit,
        },
        rowCount: visible.length,
        type: 'table',
      });
      preview = visible.slice(0, PREVIEW_ROWS);
      context.emitArtifact({
        artifactId,
        columns: ['bucket', 'value'],
        preview,
        rowCount: visible.length,
        type: 'table',
      });
    }

    await this.auditQuery(context, metric, {
      comparison: 'none',
      dimension: null,
      durationMs: Date.now() - startedAt,
      from,
      grain,
      rowCount: visible.length,
      suppressedCount,
      to,
      totalSuppressed: false,
    });

    return {
      ...(artifactId && preview ? { artifactId, preview } : {}),
      from,
      grain,
      key: metric.key,
      name: metric.name,
      ...(suppressedCount > 0
        ? { note: disclosureNote(suppressedCount, minCellSize) }
        : {}),
      rowCount: visible.length,
      suppressed: suppressedCount > 0,
      suppressedCount,
      to,
      unit: metric.unit,
    };
  }

  /**
   * 组装 SQL 与参数。
   *
   * @param context 运行上下文
   * @param metric 指标
   * @param from 起始日期
   * @param to 结束日期
   * @param grain 时间粒度
   * @param dimension 维度
   */
  private sql(
    context: ToolRunContext,
    metric: Parameters<typeof buildMetricSql>[0]['metric'],
    from: string,
    to: string,
    grain?: MetricGrain,
    dimension?: string,
  ): [string, unknown[]] {
    const built = buildMetricSql({
      dimension,
      from,
      grain,
      limit: MAX_ROWS,
      metric,
      scope: context.scope,
      timeZone: context.timeZone,
      to,
    });
    return [built.sql, built.params];
  }
}
