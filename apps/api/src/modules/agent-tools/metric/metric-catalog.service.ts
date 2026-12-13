import type { AgentMetricRevision } from '@vben/contracts';

import type { AuditContext } from '../../audit/audit-context';

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { MetricDefinitionRevisionEntity } from '../../agent/entities/metric-definition-revision.entity';
import { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';
import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../../audit/audit-context';
import { AgentAuditService } from '../../audit/audit.service';
import { compileMetricExpression } from './metric-expression';
import { MetricValidationService } from './metric-validation.service';

/** 候选指标 */
export interface MetricCandidate {
  /** 指标条目 */
  metric: MetricDefinitionEntity;
  /** 命中分数 */
  score: number;
}

/** 指标写入入参 */
export type MetricUpsertInput = {
  /** 指标 key */
  key: string;
  /** 变更说明，写入版本快照 */
  changeNote?: string;
} & Partial<MetricDefinitionEntity>;

/** 指标版本快照：只含可运营字段，不含主键与时间戳 */
export type MetricSnapshot = {
  aggregation: string;
  dimensions: string[];
  expression: string;
  filters: unknown[];
  key: string;
  measure: null | string;
  name: string;
  sourceTable: string;
  status: number;
  synonyms: string[];
  timeField: string;
  unit: string;
};

/** 批量导入结果 */
export interface MetricImportOutcome {
  /** 新建数量 */
  created: number;
  /** 更新数量 */
  updated: number;
  /** 因同名且未覆盖而跳过数量 */
  skipped: number;
}

/** 版本动作类型 */
type RevisionAction = 'create' | 'import' | 'rollback' | 'seed' | 'update';

/**
 * 指标目录。
 *
 * `search_metrics` 只做同义词与名称匹配，不调用模型：
 * 目录规模在几十条时规则足够准，也避免再引入一次模型调用。
 *
 * 所有写入都会追加版本快照；当前表只保留最新口径，回滚通过复制历史
 * 快照生成新版本，不覆盖历史。
 */
@Injectable()
export class MetricCatalogService {
  constructor(
    @InjectRepository(MetricDefinitionEntity)
    private readonly repo: Repository<MetricDefinitionEntity>,
    @InjectRepository(MetricDefinitionRevisionEntity)
    private readonly revisions: Repository<MetricDefinitionRevisionEntity>,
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

  /**
   * 批量导入指标。
   *
   * 调用方必须先完成全量校验；本方法在单个事务里写入，任一指标保存失败
   * 会整体回滚，避免导入一半留下不可用目录。
   *
   * @param inputs 已通过校验的指标
   * @param auditContext 审计上下文
   * @param overwrite 是否覆盖同名指标
   */
  async importMany(
    inputs: MetricUpsertInput[],
    auditContext?: AuditContext,
    overwrite = false,
  ): Promise<MetricImportOutcome> {
    return this.repo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(MetricDefinitionEntity);
      // 事务内使用同一个连接，保证当前版本与版本快照一起提交
      const revisions = manager.getRepository(MetricDefinitionRevisionEntity);
      let created = 0;
      let skipped = 0;
      let updated = 0;
      for (const input of inputs) {
        const existing = await repo.findOne({
          where: { key: input.key },
        });
        if (existing && !overwrite) {
          skipped += 1;
          continue;
        }
        await this.writeOne(
          repo,
          revisions,
          input,
          input.changeNote?.trim() || 'YAML 导入',
          auditContext,
          'import',
        );
        if (existing) updated += 1;
        else created += 1;
      }
      return { created, skipped, updated };
    });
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
   * 指标版本历史，按版本倒序。
   *
   * @param id 指标主键
   */
  async listRevisions(id: string): Promise<AgentMetricRevision[]> {
    const metric = await this.repo.findOne({ where: { id } });
    if (!metric) throw new NotFoundException('指标不存在');
    const rows = await this.revisions.find({
      order: { version: 'ASC' },
      where: { metricId: id },
    });
    const currentSnapshot = metricSnapshot(metric);
    const result: AgentMetricRevision[] = [];
    for (const [index, row] of rows.entries()) {
      const previous = rows[index - 1];
      result.push({
        action: row.action as RevisionAction,
        changedFields: diffSnapshots(
          previous?.snapshot as MetricSnapshot | undefined,
          row.snapshot as MetricSnapshot,
        ),
        changeNote: row.changeNote,
        createdAt: row.createdAt.toISOString(),
        diffFromCurrent: diffSnapshots(
          row.snapshot as MetricSnapshot,
          currentSnapshot as MetricSnapshot,
        ),
        id: row.id,
        operatorName: row.operatorName,
        sourceVersion: row.sourceVersion,
        version: row.version,
      });
    }
    return result.toReversed();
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
   * 回滚到指定版本。
   *
   * 回滚会生成新版本，不覆盖历史；目标快照中的 `status` 会一并恢复。
   * 如果该指标仍被评测用例引用，回滚到停用版本不会删除用例，只是让
   * 新问题不再命中，历史结果仍可回看。
   *
   * @param id 指标主键
   * @param version 目标版本
   * @param auditContext 审计上下文
   * @param changeNote 回滚说明
   */
  async rollback(
    id: string,
    version: number,
    auditContext?: AuditContext,
    changeNote?: string,
  ): Promise<MetricDefinitionEntity> {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('指标不存在');
    const revision = await this.revisions.findOne({
      where: { metricId: id, version },
    });
    if (!revision) throw new NotFoundException('指标版本不存在');

    const snapshot = revision.snapshot as MetricSnapshot;
    const before = metricSnapshot(existing);
    Object.assign(existing, snapshotToConfig(snapshot), {
      updatedAt: new Date(),
      updatedBy: auditContext?.actorId ?? null,
      updatedByName: auditContext?.actorName ?? null,
      version: (existing.version ?? 1) + 1,
    });
    const saved = await this.repo.save(existing);
    await this.revisions.save(
      this.revisions.create({
        action: 'rollback',
        changeNote: changeNote?.trim() || `回滚到版本 v${version}`,
        metricId: id,
        operatorId: auditContext?.actorId ?? null,
        operatorName: auditContext?.actorName ?? null,
        snapshot: metricSnapshot(saved),
        sourceVersion: version,
        version: saved.version,
      }),
    );
    await this.audit?.record({
      action: AUDIT_ACTION.MetricRollback,
      after: metricSnapshot(saved),
      before,
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Metric,
    });
    return saved;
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
   * @param auditContext 审计上下文
   */
  async upsert(
    input: MetricUpsertInput,
    auditContext?: AuditContext,
  ): Promise<MetricDefinitionEntity> {
    const { changeNote, ...fields } = input;
    // 保存期校验：白名单 + 库内表/列存在性；不通过直接抛 422，不落库
    await this.validation.validate(fields);
    return this.writeOne(
      this.repo,
      this.revisions,
      fields,
      changeNote,
      auditContext,
      'update',
    );
  }

  /** 单个指标写入；调用方负责批量校验或事务 */
  private async writeOne(
    repo: Repository<MetricDefinitionEntity>,
    revisions: Repository<MetricDefinitionRevisionEntity>,
    input: Partial<MetricDefinitionEntity> & { key: string },
    changeNote: string | undefined,
    auditContext: AuditContext | undefined,
    action: 'import' | 'update',
  ): Promise<MetricDefinitionEntity> {
    const existing = await repo.findOne({ where: { key: input.key } });
    const aggregation = input.aggregation ?? existing?.aggregation ?? 'custom';
    const measure =
      input.measure === undefined ? (existing?.measure ?? null) : input.measure;
    const filters = input.filters ?? existing?.filters ?? [];
    const status = input.status ?? existing?.status ?? 0;
    const draft = { ...input, aggregation, filters, measure, status };
    if (aggregation !== 'custom') {
      draft.expression = compileMetricExpression(draft);
    }

    let saved: MetricDefinitionEntity;
    let before: Record<string, unknown> | undefined;
    if (existing) {
      before = metricSnapshot(existing);
      Object.assign(existing, draft, {
        updatedAt: new Date(),
        updatedBy: auditContext?.actorId ?? null,
        updatedByName: auditContext?.actorName ?? null,
        version: (existing.version ?? 1) + 1,
      });
      saved = await repo.save(existing);
    } else {
      saved = await repo.save(
        repo.create({
          ...draft,
          updatedAt: new Date(),
          updatedBy: auditContext?.actorId ?? null,
          updatedByName: auditContext?.actorName ?? null,
          version: 1,
        }),
      );
    }

    let revisionAction: 'create' | 'import' | 'update' = 'create';
    if (existing) revisionAction = action;
    else if (action === 'import') revisionAction = 'import';
    await revisions.save(
      revisions.create({
        action: revisionAction,
        changeNote: changeNote?.trim() || null,
        metricId: saved.id,
        operatorId: auditContext?.actorId ?? null,
        operatorName: auditContext?.actorName ?? null,
        snapshot: metricSnapshot(saved),
        version: saved.version,
      }),
    );
    let auditAction:
      | typeof AUDIT_ACTION.MetricCreate
      | typeof AUDIT_ACTION.MetricImport
      | typeof AUDIT_ACTION.MetricUpdate = AUDIT_ACTION.MetricCreate;
    if (action === 'import') auditAction = AUDIT_ACTION.MetricImport;
    else if (existing) auditAction = AUDIT_ACTION.MetricUpdate;
    await this.audit?.record({
      action: auditAction,
      after: metricSnapshot(saved),
      before,
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Metric,
    });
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

/** 指标快照：供版本与审计记录使用 */
export function metricSnapshot(
  row: MetricDefinitionEntity,
): Record<string, unknown> {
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

/** 历史快照转回可写入字段，防止快照里混入主键/时间戳 */
function snapshotToConfig(
  snapshot: MetricSnapshot,
): Partial<MetricDefinitionEntity> {
  return {
    aggregation: snapshot.aggregation as MetricDefinitionEntity['aggregation'],
    dimensions: Array.isArray(snapshot.dimensions) ? snapshot.dimensions : [],
    expression: snapshot.expression,
    filters: Array.isArray(snapshot.filters)
      ? (snapshot.filters as MetricDefinitionEntity['filters'])
      : [],
    key: snapshot.key,
    measure: snapshot.measure ?? null,
    name: snapshot.name,
    sourceTable: snapshot.sourceTable,
    status: snapshot.status,
    synonyms: Array.isArray(snapshot.synonyms) ? snapshot.synonyms : [],
    timeField: snapshot.timeField,
    unit: snapshot.unit ?? '',
  };
}

/** 对比两个快照的字段差异；创建版本返回全部字段 */
function diffSnapshots(
  previous: MetricSnapshot | undefined,
  current: MetricSnapshot,
): string[] {
  const currentRecord = current as unknown as Record<string, unknown>;
  if (!previous) return Object.keys(currentRecord).toSorted();
  const previousRecord = previous as unknown as Record<string, unknown>;
  return Object.keys(currentRecord)
    .filter(
      (key) =>
        JSON.stringify(previousRecord[key]) !==
        JSON.stringify(currentRecord[key]),
    )
    .toSorted();
}
