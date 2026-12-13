import type {
  AgentMetricImportIssue,
  AgentMetricImportResult,
  AgentMetricYamlExport,
  MetricAggregation,
  MetricFilter,
} from '@vben/contracts';

import type { AuditContext } from '../../audit/audit-context';
import type { MetricUpsertInput } from './metric-catalog.service';

import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { parse, stringify } from 'yaml';

import { MetricCatalogService } from './metric-catalog.service';
import { MetricValidationService } from './metric-validation.service';

/** 单次导入 YAML 最大字符数 */
const MAX_YAML_LENGTH = 1024 * 1024;

/** 单次导入最多指标数 */
const MAX_METRICS = 200;

/** 允许的聚合方式 */
const AGGREGATIONS = new Set<MetricAggregation>([
  'avg',
  'count',
  'count_distinct',
  'custom',
  'max',
  'min',
  'sum',
]);

/** 指标 key 规则：小写字母开头，允许小写字母、数字、下划线 */
const KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

/** YAML 指标条目 */
type YamlMetric = Record<string, unknown>;

/**
 * 指标 YAML 导入导出。
 *
 * 导入先做结构校验与指标口径校验，全部通过后才在一个事务里写入；
 * 只要有一条不合法就整体不落库。范围策略仍由 `metric-scope-policy.ts`
 * 决定，YAML 里不接受 scope 字段。
 */
@Injectable()
export class MetricYamlService {
  constructor(
    private readonly catalog: MetricCatalogService,
    private readonly validation: MetricValidationService,
  ) {}

  /**
   * 导出全部指标为 YAML。
   */
  async exportYaml(): Promise<AgentMetricYamlExport> {
    const rows = await this.catalog.listAll();
    const content = [
      '# Agent 指标口径导出',
      '# 范围策略不在此文件内：由服务端 metric-scope-policy.ts 按表决定。',
      '# 结构化口径的 expression 仅作展示，导入时会按聚合方式重新编译。',
      stringify(
        {
          metrics: rows.map((row) => ({
            aggregation: row.aggregation,
            dimensions: row.dimensions ?? [],
            expression: row.expression,
            filters: row.filters ?? [],
            key: row.key,
            measure: row.measure,
            name: row.name,
            sourceTable: row.sourceTable,
            status: row.status,
            synonyms: row.synonyms ?? [],
            timeField: row.timeField,
            unit: row.unit,
          })),
          version: 1,
        },
        { lineWidth: 0 },
      ),
    ].join('\n');
    return {
      content,
      count: rows.length,
      filename: `agent-metrics-${dateStamp()}.yaml`,
    };
  }

  /**
   * 导入 YAML。
   *
   * @param content YAML 文本
   * @param auditContext 审计上下文
   * @param options dryRun 为 true 时只校验；overwrite 控制同名指标是否覆盖
   */
  async importYaml(
    content: string,
    auditContext: AuditContext | undefined,
    options: { dryRun: boolean; overwrite: boolean },
  ): Promise<AgentMetricImportResult> {
    if (!content || content.length > MAX_YAML_LENGTH) {
      throw new BadRequestException(
        `YAML 内容为空或超过 ${MAX_YAML_LENGTH} 字符`,
      );
    }
    const document = parseDocument(content);
    const rawMetrics = document.metrics;
    if (rawMetrics.length > MAX_METRICS) {
      throw new BadRequestException(`单次最多导入 ${MAX_METRICS} 条指标`);
    }

    const issues: AgentMetricImportIssue[] = [];
    const inputs: MetricUpsertInput[] = [];
    const seen = new Set<string>();
    for (const [index, item] of rawMetrics.entries()) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        issues.push({
          key: `第 ${index + 1} 条`,
          message: '指标条目必须是对象',
        });
        continue;
      }
      const raw = item as YamlMetric;
      const key = readString(raw.key)?.trim() ?? '';
      const label = key || `第 ${index + 1} 条`;
      if (!key) {
        issues.push({ key: label, message: '缺少 key' });
        continue;
      }
      if (!KEY_PATTERN.test(key)) {
        issues.push({
          key,
          message: 'key 必须以小写字母开头，只含小写字母、数字、下划线',
        });
        continue;
      }
      if (seen.has(key)) {
        issues.push({ key, message: '文件内 key 重复' });
        continue;
      }
      seen.add(key);
      const normalized = this.normalizeMetric(raw, key, issues);
      if (!normalized) continue;
      try {
        await this.validation.validate(normalized);
      } catch (error) {
        issues.push(...validationIssues(error, key));
        continue;
      }
      inputs.push(normalized);
    }

    const existingMetrics = await this.catalog.listAll();
    const existingKeys = new Set(existingMetrics.map((m) => m.key));
    let created = 0;
    let updated = 0;
    let skipped = 0;
    for (const input of inputs) {
      if (!existingKeys.has(input.key)) {
        created += 1;
        continue;
      }
      if (options.overwrite) {
        updated += 1;
      } else {
        skipped += 1;
        issues.push({
          key: input.key,
          message: '同名指标已存在；勾选「覆盖同名指标」后再导入',
        });
      }
    }

    if (options.dryRun || issues.length > 0) {
      return {
        created: options.dryRun ? created : 0,
        dryRun: options.dryRun,
        issues,
        skipped,
        total: rawMetrics.length,
        updated: options.dryRun ? updated : 0,
      };
    }

    const outcome = await this.catalog.importMany(
      inputs,
      auditContext,
      options.overwrite,
    );
    return {
      ...outcome,
      dryRun: false,
      issues: [],
      total: rawMetrics.length,
    };
  }

  /** 结构归一化；缺字段直接记问题，不进入校验 */
  private normalizeMetric(
    raw: YamlMetric,
    key: string,
    issues: AgentMetricImportIssue[],
  ): MetricUpsertInput | null {
    const name = readString(raw.name)?.trim();
    const sourceTable = readString(raw.sourceTable)?.trim();
    const timeField = readString(raw.timeField)?.trim();
    if (!name) issues.push({ key, field: 'name', message: '缺少指标名' });
    if (!sourceTable)
      issues.push({ key, field: 'sourceTable', message: '缺少取数表' });
    if (!timeField)
      issues.push({ key, field: 'timeField', message: '缺少时间字段' });

    const aggregation = readString(raw.aggregation)?.trim();
    if (aggregation && !AGGREGATIONS.has(aggregation as MetricAggregation)) {
      issues.push({
        field: 'aggregation',
        key,
        message: `不支持的聚合方式：${aggregation}`,
      });
    }
    const dimensions = readStringArray(raw.dimensions);
    const synonyms = readStringArray(raw.synonyms);
    const filters = Array.isArray(raw.filters) ? raw.filters : [];
    const status = raw.status;
    if (status !== undefined && status !== 0 && status !== 1) {
      issues.push({ field: 'status', key, message: 'status 只能是 0 或 1' });
    }
    if (!dimensions) {
      issues.push({
        field: 'dimensions',
        key,
        message: 'dimensions 必须是字符串数组',
      });
    }
    if (!synonyms) {
      issues.push({
        field: 'synonyms',
        key,
        message: 'synonyms 必须是字符串数组',
      });
    }
    if (!Array.isArray(raw.filters)) {
      issues.push({ field: 'filters', key, message: 'filters 必须是数组' });
    }
    if (issues.some((issue) => issue.key === key)) return null;

    return {
      aggregation: aggregation as MetricAggregation | undefined,
      dimensions: dimensions ?? [],
      expression: readString(raw.expression)?.trim() || '',
      filters: filters as MetricFilter[],
      key,
      measure:
        raw.measure === null || raw.measure === undefined
          ? null
          : (readString(raw.measure) ?? null),
      name: name ?? '',
      sourceTable: sourceTable ?? '',
      status: status as number | undefined,
      synonyms: synonyms ?? [],
      timeField: timeField ?? '',
      unit: readString(raw.unit)?.trim() ?? '',
    };
  }
}

/** 读取 YAML 文档；格式错误统一转 400 */
function parseDocument(content: string): { metrics: unknown[] } {
  let parsed: unknown;
  try {
    parsed = parse(content);
  } catch (error) {
    throw new BadRequestException(`YAML 解析失败：${messageOf(error)}`);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new BadRequestException('YAML 根节点必须是对象');
  }
  const metrics = (parsed as { metrics?: unknown }).metrics;
  if (!Array.isArray(metrics)) {
    throw new BadRequestException('YAML 缺少 metrics 数组');
  }
  return { metrics };
}

/** 校验异常转逐项问题 */
function validationIssues(
  error: unknown,
  key: string,
): AgentMetricImportIssue[] {
  if (error instanceof UnprocessableEntityException) {
    const response = error.getResponse() as {
      details?: { issues?: { field?: string; message?: string }[] };
    };
    const items = response.details?.issues;
    if (Array.isArray(items) && items.length > 0) {
      return items.map((item) => ({
        field: item.field,
        key,
        message: item.message ?? '配置不合法',
      }));
    }
  }
  return [{ key, message: messageOf(error) }];
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function readStringArray(value: unknown): null | string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  return value.every((item) => typeof item === 'string') ? value : null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 文件名用 Asia/Shanghai 日期时间，避免服务器时区差异 */
function dateStamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}${get('month')}${get('day')}-${get('hour')}${get('minute')}`;
}
