import type { AgentMetricEvalCaseDraft } from '@vben/contracts';

import type { AuditContext } from '../../audit/audit-context';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  MetricCatalogService,
  scoreMetric,
} from '../../agent-tools/metric/metric-catalog.service';
import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../../audit/audit-context';
import { AgentAuditService } from '../../audit/audit.service';
import { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import { AgentEvalCaseEntity } from '../entities/agent-eval-case.entity';
import { MetricDefinitionEntity } from '../entities/metric-definition.entity';

/** 发布门槛：golden set 选对率下限 */
export const EVAL_PASS_THRESHOLD = 0.85;

/** 单条评测结果 */
export interface AgentEvalCaseResult {
  /** 用例输入 */
  input: string;
  /** 是否通过 */
  passed: boolean;
  /** 实际选中的指标 */
  picked: null | string;
  /** 期望指标 */
  expected: string[];
}

/** 发布前评测报告 */
export interface AgentEvalReport {
  /** 是否有可执行用例 */
  applicable: boolean;
  /** 通过率，无用例时为 0 */
  accuracy: number;
  /** 通过数 */
  passed: number;
  /** 总数 */
  total: number;
  /** 失败明细，最多保留 20 条 */
  failures: AgentEvalCaseResult[];
}

/** 用例写入体（新增时带 agentKey；更新时不允许改 key） */
export interface AgentEvalCaseWriteInput {
  /** 是否参与评测，缺省沿用原值或 true */
  enabled?: boolean;
  /** 期望命中的指标 key，写入前去重 trim */
  expected: string[];
  /** 所属 Agent key，仅新增时传 */
  agentKey?: string;
  /** 问题 */
  input: string;
  /** 标签 */
  tags?: string[];
}

/**
 * 归一化指标 key：逐项 trim，去空白项；大小写不敏感去重，保留首次出现的写法。
 *
 * @param values 原始指标 key 列表
 */
function normalizeMetrics(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values ?? []) {
    const value = String(raw ?? '').trim();
    if (!value) continue;
    const lower = value.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(value);
  }
  return result;
}

/**
 * 归一化标签：逐项 trim、去空白项，按原样大小写去重。
 *
 * @param values 原始标签列表
 */
function normalizeTags(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values ?? []) {
    const value = String(raw ?? '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

/**
 * Agent golden set 回归。
 *
 * P1 先校验指标选择这一层：用例的 `expected_metrics` 必须命中
 * 当前指标目录的同义词打分结果。发布接口在真正改状态前调用，
 * 没有启用用例时跳过并打日志，避免新 Agent 被空集卡死。
 */
@Injectable()
export class AgentEvaluationService {
  constructor(
    @InjectRepository(AgentEvalCaseEntity)
    private readonly cases: Repository<AgentEvalCaseEntity>,
    private readonly metrics: MetricCatalogService,
    @InjectRepository(AgentDefinitionEntity)
    private readonly definitions?: Repository<AgentDefinitionEntity>,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 删除指标前检查评测引用；被引用时拒绝删除，引导先停用或改用例。
   *
   * @param metricKey 指标 key
   */
  async assertMetricDeletable(metricKey: string): Promise<void> {
    const count = await this.countCasesByMetrics([metricKey]);
    const references = count.get(metricKey) ?? 0;
    if (references > 0) {
      throw new ConflictException(
        `指标 ${metricKey} 被 ${references} 条评测用例引用，不能删除；请先停用指标或调整用例`,
      );
    }
  }

  /**
   * 统计每个指标被多少条评测用例引用。
   *
   * 指标可能与多个 Agent 的用例关联，这里按指标 key 跨 Agent 汇总。
   *
   * @param metricKeys 指标 key 列表
   */
  async countCasesByMetrics(
    metricKeys: string[],
  ): Promise<Map<string, number>> {
    const wanted = new Set(metricKeys);
    const counts = new Map<string, number>(metricKeys.map((key) => [key, 0]));
    if (wanted.size === 0) return counts;
    const cases = await this.cases.find();
    for (const item of cases) {
      for (const key of item.expectedMetrics ?? []) {
        if (wanted.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }

  /**
   * 新增一条用例；agentKey 必须对应已存在的定义。
   *
   * @param input 写入体
   */
  async createCase(
    input: AgentEvalCaseWriteInput,
    auditContext?: AuditContext,
  ): Promise<AgentEvalCaseEntity> {
    const agentKey = input.agentKey?.trim() ?? '';
    if (!agentKey) throw new BadRequestException('Agent key 不能为空');
    await this.assertAgentExists(agentKey);

    const inputText = input.input.trim();
    if (!inputText) throw new BadRequestException('用例输入不能为空');

    const expected = normalizeMetrics(input.expected);
    if (expected.length === 0) {
      throw new BadRequestException('期望指标不能为空');
    }

    const created = this.cases.create({
      agentKey,
      enabled: input.enabled ?? true,
      expectedMetrics: expected,
      input: inputText,
      tags: normalizeTags(input.tags ?? []),
    });
    const saved = await this.cases.save(created);
    await this.audit?.record({
      action: AUDIT_ACTION.EvalCaseCreate,
      after: evalCaseSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.agentKey,
      resourceType: AUDIT_RESOURCE.EvalCase,
    });
    return saved;
  }

  /**
   * 按指标生成总量、分组、趋势三条评测用例，已存在同输入时跳过。
   *
   * @param metric 指标
   * @param agentKey 目标 Agent key
   * @param auditContext 审计上下文
   */
  async createMetricCases(
    metric: Pick<MetricDefinitionEntity, 'key' | 'name'>,
    agentKey: string,
    auditContext?: AuditContext,
  ): Promise<{
    created: number;
    items: AgentEvalCaseEntity[];
    skipped: number;
  }> {
    const normalizedAgentKey = agentKey.trim();
    if (!normalizedAgentKey) {
      throw new BadRequestException('Agent key 不能为空');
    }
    const existing = await this.cases.find({
      where: { agentKey: normalizedAgentKey },
    });
    const items: AgentEvalCaseEntity[] = [];
    let skipped = 0;
    for (const draft of buildMetricEvalCaseDrafts(metric)) {
      const duplicated = existing.some(
        (item) =>
          item.input.trim() === draft.input &&
          (item.expectedMetrics ?? []).includes(metric.key),
      );
      if (duplicated) {
        skipped += 1;
        continue;
      }
      const saved = await this.createCase(
        {
          agentKey: normalizedAgentKey,
          enabled: true,
          expected: draft.expected,
          input: draft.input,
          tags: draft.tags,
        },
        auditContext,
      );
      items.push(saved);
    }
    return { created: items.length, items, skipped };
  }

  /**
   * 跑某个定义的 golden set。
   *
   * @param definition 待发布的定义
   */
  async evaluate(definition: AgentDefinitionEntity): Promise<AgentEvalReport> {
    const cases = await this.cases.find({
      order: { createdAt: 'ASC' },
      where: { agentKey: definition.key, enabled: true },
    });
    if (cases.length === 0) {
      return {
        accuracy: 0,
        applicable: false,
        failures: [],
        passed: 0,
        total: 0,
      };
    }

    const metrics = await this.metrics.listEnabled();
    const results = cases.map((item) => {
      const expected = (item.expectedMetrics ?? []).filter(Boolean);
      const top = metrics
        .map((metric) => ({
          key: metric.key,
          score: scoreMetric(metric, item.input),
        }))
        .toSorted((a, b) => b.score - a.score)[0];
      const picked = top && top.score > 0 ? top.key : null;
      const passed =
        expected.length === 0
          ? picked === null
          : picked !== null && expected.includes(picked);
      return {
        expected,
        input: item.input,
        passed,
        picked,
      };
    });
    const passed = results.filter((item) => item.passed).length;
    return {
      accuracy: passed / results.length,
      applicable: true,
      failures: results.filter((item) => !item.passed).slice(0, 20),
      passed,
      total: results.length,
    };
  }

  /**
   * 按 Agent key 取用例，创建时间升序，与 evaluate 内部的取用顺序一致。
   *
   * @param agentKey Agent key
   */
  async listCases(
    agentKey: string,
  ): Promise<{ items: AgentEvalCaseEntity[]; total: number }> {
    const items = await this.cases.find({
      order: { createdAt: 'ASC' },
      where: { agentKey },
    });
    return { items, total: items.length };
  }

  /**
   * 删除一条用例。
   *
   * @param id 用例主键
   */
  async removeCase(
    id: string,
    auditContext?: AuditContext,
  ): Promise<{ id: string }> {
    const found = await this.cases.findOne({ where: { id } });
    if (!found) throw new NotFoundException('评测用例不存在');
    await this.cases.remove(found);
    await this.audit?.record({
      action: AUDIT_ACTION.EvalCaseDelete,
      before: evalCaseSnapshot(found),
      after: {},
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: found.id,
      resourceKey: found.agentKey,
      resourceType: AUDIT_RESOURCE.EvalCase,
    });
    return { id };
  }

  /**
   * 更新用例；不允许改动所属 Agent key。
   *
   * @param id 用例主键
   * @param patch 补丁
   */
  async updateCase(
    id: string,
    patch: AgentEvalCaseWriteInput,
    auditContext?: AuditContext,
  ): Promise<AgentEvalCaseEntity> {
    const found = await this.cases.findOne({ where: { id } });
    if (!found) throw new NotFoundException('评测用例不存在');
    const before = evalCaseSnapshot(found);

    const inputText = patch.input.trim();
    if (!inputText) throw new BadRequestException('用例输入不能为空');

    const expected = normalizeMetrics(patch.expected);
    if (expected.length === 0) {
      throw new BadRequestException('期望指标不能为空');
    }

    Object.assign(found, {
      enabled: patch.enabled ?? found.enabled,
      expectedMetrics: expected,
      input: inputText,
      tags: normalizeTags(patch.tags ?? found.tags),
    });
    const saved = await this.cases.save(found);
    await this.audit?.record({
      action: AUDIT_ACTION.EvalCaseUpdate,
      before,
      after: evalCaseSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.agentKey,
      resourceType: AUDIT_RESOURCE.EvalCase,
    });
    return saved;
  }

  /**
   * 校验 agentKey 对应一条已存在的定义。
   *
   * @param agentKey Agent key
   */
  private async assertAgentExists(agentKey: string): Promise<void> {
    if (!this.definitions) {
      throw new NotFoundException(`Agent 定义 ${agentKey} 不存在`);
    }
    const exists = await this.definitions.findOne({ where: { key: agentKey } });
    if (!exists) {
      throw new NotFoundException(`Agent 定义 ${agentKey} 不存在`);
    }
  }
}

/** 用例快照：供审计 before/after 记录使用 */
function evalCaseSnapshot(row: AgentEvalCaseEntity): Record<string, unknown> {
  return {
    agentKey: row.agentKey,
    enabled: row.enabled,
    expected: row.expectedMetrics ?? [],
    input: row.input,
    tags: row.tags ?? [],
  };
}

/**
 * 指标接入后的评测模板：总量、分组、趋势各一条。
 *
 * 只校验指标选择是否正确，不把某一次回答的数值当标准答案。
 *
 * @param metric 指标
 */
export function buildMetricEvalCaseDrafts(
  metric: Pick<MetricDefinitionEntity, 'key' | 'name'>,
): AgentMetricEvalCaseDraft[] {
  return [
    {
      expected: [metric.key],
      input: `本月${metric.name}是多少`,
      tags: ['指标接入', metric.key],
    },
    {
      expected: [metric.key],
      input: `按部门看${metric.name}`,
      tags: ['指标接入', '分组', metric.key],
    },
    {
      expected: [metric.key],
      input: `近 7 天${metric.name}趋势`,
      tags: ['指标接入', '趋势', metric.key],
    },
  ];
}
