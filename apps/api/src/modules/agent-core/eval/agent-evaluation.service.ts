import type { AgentDefinitionEntity } from '../entities/agent-definition.entity';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  MetricCatalogService,
  scoreMetric,
} from '../../agent-tools/metric-catalog.service';
import { AgentEvalCaseEntity } from '../entities/agent-eval-case.entity';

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
  ) {}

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
}
