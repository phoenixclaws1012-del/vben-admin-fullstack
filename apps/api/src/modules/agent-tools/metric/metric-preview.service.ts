import type {
  AgentMetricPreviewInput,
  AgentMetricPreviewResult,
  MetricComparison,
  MetricComparisonResult,
  MetricGrain,
} from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { AuditContext } from '../../audit/audit-context';

import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  RequestTimeoutException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';
import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../../audit/audit-context';
import { AgentAuditService } from '../../audit/audit.service';
import { DataScopeService } from '../../data-scope/data-scope.service';
import { ReadonlyQueryService } from '../readonly-query.service';
import {
  disclosureNote,
  shouldSuppressTotal,
  suppressSmallCells,
} from './metric-disclosure';
import { buildMetricSql } from './metric-query.builder';
import { scopeFingerprint } from './metric-scope-fingerprint';
import { policyFor } from './metric-scope-policy';
import { compareValues, resolveComparisonWindow } from './metric-window';

/** 试算最多返回行数 */
const PREVIEW_LIMIT = 20;

/** 时间序列最多保留的桶数，避免按日查询被 20 行截断 */
const SERIES_LIMIT = 90;

/** 试算单次语句超时（毫秒） */
const PREVIEW_TIMEOUT_MS = 3000;

/** 默认时区（与工具试运行一致，按自然日过滤） */
const DEFAULT_TIME_ZONE = 'Asia/Shanghai';

/** YYYY-MM-DD */
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 合法的粒度与对比枚举 */
const GRAINS = new Set<MetricGrain>(['day', 'month', 'week']);
const COMPARISONS = new Set<MetricComparison>([
  'none',
  'previous_period',
  'previous_year',
]);

/**
 * 指标上线前试算。
 *
 * 只接受指标 id、日期范围与可选分组维度；SQL 完全由库里的指标定义经
 * `buildMetricSql` 拼出，接口层不接收也不拼接任何用户 SQL。只读池执行，
 * 单次 3 秒超时；错误只返回稳定文案，不透出堆栈、SQL 原文、连接串或库名。
 */
@Injectable()
export class MetricPreviewService {
  private readonly logger = new Logger(MetricPreviewService.name);

  constructor(
    @InjectRepository(MetricDefinitionEntity)
    private readonly repo: Repository<MetricDefinitionEntity>,
    private readonly dataScope: DataScopeService,
    private readonly readonlyQuery: ReadonlyQueryService,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 把 pg 错误码映射成稳定的 HTTP 异常；其它错误统一兜底文案，
   * 不携带堆栈、SQL 原文、连接串或库名。
   *
   * @param error 只读池抛出的错误
   */
  mapQueryError(error: unknown): HttpException {
    const code = pgErrorCode(error);
    switch (code) {
      case '42P01': {
        return new UnprocessableEntityException('数据表不存在');
      }
      case '42703': {
        return new UnprocessableEntityException('字段不存在');
      }
      case '57014': {
        return new RequestTimeoutException('查询超时（3 秒）');
      }
      case '42501': {
        return new ForbiddenException('无查询权限');
      }
      default: {
        this.logger.warn(`指标试算失败：${code || 'unknown'}`);
        return new InternalServerErrorException('试算失败，请检查指标配置');
      }
    }
  }

  /**
   * 按指标 id 试算一次。
   *
   * @param id 指标主键
   * @param user 当前登录用户（用于数据范围）
   * @param input 日期范围与可选维度
   */
  async preview(
    id: string,
    user: AuthUser,
    input: AgentMetricPreviewInput,
    auditContext?: AuditContext,
  ): Promise<AgentMetricPreviewResult> {
    const from = String(input.from ?? '');
    const to = String(input.to ?? '');
    if (!isValidDateText(from) || !isValidDateText(to)) {
      throw new BadRequestException('日期格式不正确，应为 YYYY-MM-DD');
    }
    if (from > to) {
      throw new BadRequestException('起始日期不能晚于结束日期');
    }

    const metric = await this.repo.findOne({ where: { id } });
    if (!metric) throw new NotFoundException('指标不存在');

    const dimension = String(input.dimension ?? '').trim();
    if (dimension && !(metric.dimensions ?? []).includes(dimension)) {
      throw new BadRequestException(`维度 ${dimension} 不属于该指标`);
    }

    const grain = String(input.grain ?? '').trim() as '' | MetricGrain;
    if (grain && !GRAINS.has(grain)) {
      throw new BadRequestException(`不支持的时间粒度：${grain}`);
    }
    const comparison = String(
      input.comparison ?? 'none',
    ).trim() as MetricComparison;
    if (!COMPARISONS.has(comparison)) {
      throw new BadRequestException(`不支持的对比方式：${comparison}`);
    }
    if (grain && dimension) {
      throw new BadRequestException('时间粒度与分组维度不能同时使用');
    }
    if (comparison !== 'none' && (dimension || grain)) {
      throw new BadRequestException('周期对比只支持不分组的总量查询');
    }

    const scope = await this.dataScope.resolve(user);

    const timeZone = resolveTimeZone(input.timezone);

    let built;
    try {
      built = buildMetricSql({
        dimension: dimension || undefined,
        from,
        grain: grain || undefined,
        limit: grain ? SERIES_LIMIT : PREVIEW_LIMIT,
        metric,
        scope,
        timeZone,
        to,
      });
    } catch (error) {
      // 白名单不合法：表 / 表达式 / 时间字段，复用 assert 抛出的文案
      throw new UnprocessableEntityException(describeSafely(error));
    }

    // 最后一道闸：只允许 SELECT，拒绝任何分号（builder 已保证，这里兜底）
    const normalized = built.sql.trim();
    if (!/^select\b/i.test(normalized) || built.sql.includes(';')) {
      this.logger.error('指标试算 SQL 构造异常');
      throw new InternalServerErrorException('指标查询构造异常');
    }

    let result;
    try {
      result = await this.readonlyQuery.queryWithColumns<
        Record<string, unknown>
      >(built.sql, built.params, PREVIEW_TIMEOUT_MS);
    } catch (error) {
      throw this.mapQueryError(error);
    }

    // 小样本抑制：按分组内不同主体数判定，互补抑制由引擎统一处理
    const minCellSize = policyFor(metric.sourceTable).minCellSize;
    const countable = result.rows.map((row) => ({
      row,
      subjects: Number(row.__subjects ?? 0),
      value: Number(row.value ?? 0),
    }));
    // 空窗口的单行 0 是事实，不是小样本；不能显示成「被隐藏」
    const emptyWindow =
      countable.length === 1 &&
      countable[0]?.subjects === 0 &&
      countable[0]?.value === 0;
    const { rows: kept, suppressedCount } = emptyWindow
      ? { rows: countable, suppressedCount: 0 }
      : suppressSmallCells(countable, minCellSize);
    const rows = kept.map(({ row }) => {
      const visible = { ...row };
      delete visible.__subjects;
      return visible;
    });
    const rowCount = rows.length;

    // 周期对比：只对不分组总量计算，且对比窗口同样走披露抑制
    const comparisonResult =
      comparison === 'none'
        ? undefined
        : await this.buildComparison(
            metric,
            from,
            to,
            comparison,
            rows,
            scope,
            timeZone,
            minCellSize,
          );

    await this.audit?.record({
      action: AUDIT_ACTION.MetricTest,
      after: {
        comparison,
        dimension: dimension || null,
        grain: grain || null,
        rowCount,
        scopeKey: scopeFingerprint(scope),
        suppressedCount,
      },
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: metric.id,
      resourceKey: metric.key,
      resourceType: AUDIT_RESOURCE.Metric,
    });
    return {
      columns: result.columns.filter((column) => column !== '__subjects'),
      ...(comparisonResult ? { comparison: comparisonResult } : {}),
      ...(suppressedCount > 0
        ? { note: disclosureNote(suppressedCount, minCellSize) }
        : {}),
      ...(grain ? { grain } : {}),
      rows,
      rowCount,
      suppressedCount,
    };
  }

  /**
   * 查询对比窗口并计算差值。
   *
   * @param metric 指标
   * @param from 当前起始日
   * @param to 当前结束日
   * @param comparison 对比方式
   * @param currentRows 当前窗口的可见结果
   * @param scope 数据范围
   * @param timeZone 时区
   * @param minCellSize 披露阈值
   */
  private async buildComparison(
    metric: MetricDefinitionEntity,
    from: string,
    to: string,
    comparison: MetricComparison,
    currentRows: Record<string, unknown>[],
    scope: Awaited<ReturnType<DataScopeService['resolve']>>,
    timeZone: string,
    minCellSize: number,
  ): Promise<MetricComparisonResult | undefined> {
    const window = resolveComparisonWindow(from, to, comparison);
    if (!window) return undefined;
    const built = buildMetricSql({
      from: window.from,
      limit: 1,
      metric,
      scope,
      timeZone,
      to: window.to,
    });
    const previous = await this.readonlyQuery.query<{
      __subjects: number | string;
      value: number | string;
    }>(built.sql, built.params);
    const previousSubjects = Number(previous[0]?.__subjects ?? 0);
    const previousRaw = Number(previous[0]?.value ?? 0);
    const empty = previousSubjects === 0 && previousRaw === 0;
    const suppressed =
      !empty && shouldSuppressTotal(previousSubjects, minCellSize);
    const previousValue = suppressed ? null : previousRaw;
    const currentValue =
      currentRows.length === 1 ? Number(currentRows[0]?.value ?? 0) : null;
    return {
      ...compareValues(currentValue, previousValue),
      from: window.from,
      label: window.label,
      previousValue,
      suppressed,
      to: window.to,
    };
  }
}

/** 读取 pg 错误码（兼容 pg 原生错误与驱动包装） */
function pgErrorCode(error: unknown): string {
  const record = error as {
    code?: string;
    driverError?: { code?: string };
  };
  return String(record?.code ?? record?.driverError?.code ?? '');
}

/**
 * 解析试算时区：只接受 IANA 时区标识；缺省或非法一律回退默认时区，不报错。
 *
 * @param timezone 前端传来的时区，可空
 */
function resolveTimeZone(timezone?: string): string {
  const raw = String(timezone ?? '').trim();
  if (!raw) return DEFAULT_TIME_ZONE;
  try {
    // 构造即校验时区合法性，非法值会抛 RangeError
    const probe = new Intl.DateTimeFormat('en-CA', { timeZone: raw });
    return probe.resolvedOptions().timeZone ? raw : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** 白名单断言失败的人话文案兜底 */
function describeSafely(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  return message || '指标配置不合法';
}

/** 严格校验 YYYY-MM-DD，拒绝非法日历日期（如 2026-13-99） */
function isValidDateText(text: string): boolean {
  const match = DATE_RE.exec(text);
  if (!match) return false;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return (
    date.getFullYear() === Number(year) &&
    date.getMonth() === Number(month) - 1 &&
    date.getDate() === Number(day)
  );
}
