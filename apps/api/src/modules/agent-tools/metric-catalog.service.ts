import type { AuditContext } from '../audit/audit-context';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { MetricDefinitionEntity } from '../agent/entities/metric-definition.entity';
import { AUDIT_ACTION, AUDIT_RESOURCE } from '../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../audit/audit-context';
import { AgentAuditService } from '../audit/audit.service';
import { compileMetricExpression } from './metric-expression';
import { MetricValidationService } from './metric-validation.service';

/** 候选指标 */
export interface MetricCandidate {
  /** 指标条目 */
  metric: MetricDefinitionEntity;
  /** 命中分数 */
  score: number;
}

/**
 * 指标目录。
 *
 * `search_metrics` 只做同义词与名称匹配，不调用模型：
 * 目录规模在几十条时规则足够准，也避免再引入一次模型调用。
 */
@Injectable()
export class MetricCatalogService {
  constructor(
    @InjectRepository(MetricDefinitionEntity)
    private readonly repo: Repository<MetricDefinitionEntity>,
    private readonly validation: MetricValidationService,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 按主键取指标，停用的也返回，供配置页编辑与试算。
   *
   * @param id 主键
   */
  async findById(id: string): Promise<MetricDefinitionEntity> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new Error('指标不存在');
    return found;
  }

  /**
   * 按 key 取指标，停用的不返回。
   *
   * @param key 指标 key
   */
  async findByKey(key: string): Promise<MetricDefinitionEntity> {
    const found = await this.repo.findOne({ where: { key, status: 1 } });
    if (!found) throw new Error(`指标 ${key} 不存在或已停用`);
    return found;
  }

  /** 全部指标，配置页用 */
  async listAll(): Promise<MetricDefinitionEntity[]> {
    return this.repo.find({ order: { key: 'ASC' } });
  }

  /** 启用中的指标 */
  async listEnabled(): Promise<MetricDefinitionEntity[]> {
    return this.repo.find({ order: { key: 'ASC' }, where: { status: 1 } });
  }

  /**
   * 删除指标。
   *
   * @param id 主键
   */
  async remove(id: string, auditContext?: AuditContext): Promise<void> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) return;
    await this.repo.delete(id);
    await this.audit?.record({
      action: AUDIT_ACTION.MetricDelete,
      before: metricSnapshot(found),
      after: {},
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: found.id,
      resourceKey: found.key,
      resourceType: AUDIT_RESOURCE.Metric,
    });
  }

  /**
   * 按问题文本找候选指标，取 top N。
   *
   * @param question 自包含问题
   * @param limit 最多返回条数
   */
  async search(question: string, limit = 5): Promise<MetricCandidate[]> {
    const text = String(question ?? '');
    const metrics = await this.listEnabled();
    const scored = metrics
      .map((metric) => ({ metric, score: scoreMetric(metric, text) }))
      .filter((item) => item.score > 0)
      .toSorted((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  /**
   * 目录摘要，放进静态层给模型一个全局视图。
   */
  async summary(): Promise<string> {
    const metrics = await this.listEnabled();
    return metrics
      .map((item) => `${item.key}（${item.name}，单位 ${item.unit || '无'}）`)
      .join('；');
  }

  /**
   * 新增或更新指标。
   *
   * @param input 指标字段
   */
  async upsert(
    input: Partial<MetricDefinitionEntity> & { key: string },
    auditContext?: AuditContext,
  ): Promise<MetricDefinitionEntity> {
    // 结构化口径：合并旧值后编译表达式，表达式只作为展示与检索缓存
    const existing = await this.repo.findOne({ where: { key: input.key } });
    const aggregation = input.aggregation ?? existing?.aggregation ?? 'custom';
    const measure =
      input.measure === undefined ? (existing?.measure ?? null) : input.measure;
    const filters = input.filters ?? existing?.filters ?? [];
    const draft = { ...input, aggregation, filters, measure };
    if (aggregation !== 'custom') {
      draft.expression = compileMetricExpression(draft);
    }

    // 保存期校验：白名单 + 库内表/列存在性；不通过直接抛 422，不落库
    await this.validation.validate(draft);
    let saved: MetricDefinitionEntity;
    if (existing) {
      const before = metricSnapshot(existing);
      Object.assign(existing, draft);
      saved = await this.repo.save(existing);
      await this.audit?.record({
        action: AUDIT_ACTION.MetricUpdate,
        before,
        after: metricSnapshot(saved),
        context: auditContext ?? EMPTY_AUDIT_CONTEXT,
        resourceId: saved.id,
        resourceKey: saved.key,
        resourceType: AUDIT_RESOURCE.Metric,
      });
    } else {
      saved = await this.repo.save(this.repo.create(draft));
      await this.audit?.record({
        action: AUDIT_ACTION.MetricCreate,
        after: metricSnapshot(saved),
        context: auditContext ?? EMPTY_AUDIT_CONTEXT,
        resourceId: saved.id,
        resourceKey: saved.key,
        resourceType: AUDIT_RESOURCE.Metric,
      });
    }
    return saved;
  }
}

/**
 * 给指标打分：名称命中权重最高，其次同义词，最后 key。
 *
 * @param metric 指标
 * @param question 问题文本
 */
export function scoreMetric(
  metric: MetricDefinitionEntity,
  question: string,
): number {
  if (!question) return 0;
  let score = 0;
  if (question.includes(metric.name)) score += 3;
  for (const synonym of metric.synonyms ?? []) {
    // 长同义词更具体：「登录失败」应压过「登录」
    if (synonym && question.includes(synonym)) {
      score += 2 + (synonym.length >= 4 ? 1 : 0);
    }
  }
  if (question.toLowerCase().includes(metric.key)) score += 1;
  return score;
}

/** 指标快照：供审计 before/after 记录使用 */
function metricSnapshot(row: MetricDefinitionEntity): Record<string, unknown> {
  return {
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
  };
}
