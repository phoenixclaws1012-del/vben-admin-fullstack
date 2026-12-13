import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { scoreMetric } from '../../agent-tools/metric/metric-catalog.service';

/** 评测集与指标目录同源于迁移里的演示数据 */
interface GoldenCase {
  /** 期望指标，null 表示应无候选 */
  expectMetric: null | string;
  /** 用户问题 */
  question: string;
}

/** 指标目录快照，与 1796642000000 迁移保持一致 */
const METRICS = [
  {
    key: 'new_users',
    name: '新增用户数',
    synonyms: ['新增用户', '新用户', '注册数', '新增账号'],
  },
  {
    key: 'total_users',
    name: '用户总数',
    synonyms: ['用户数', '总人数', '账号总数'],
  },
  {
    key: 'logins',
    name: '登录次数',
    synonyms: ['登录', '登录量', '登录次数'],
  },
  {
    key: 'failed_logins',
    name: '登录失败次数',
    synonyms: ['登录失败', '失败登录', '密码错误'],
  },
  {
    key: 'operations',
    name: '操作次数',
    synonyms: ['操作', '操作量', '操作次数', '日志数'],
  },
].map((item) => item as unknown as MetricDefinitionEntity);

/**
 * 指标选择评测。
 *
 * 验收要求选对率 ≥85%；这里跑的是纯规则打分，不调用模型，
 * 因此可以直接进 CI，不需要模型网关。
 */
describe('statistics 指标选择', () => {
  const file = join(
    process.cwd(),
    'src/modules/agents/statistics/eval/statistics.golden.jsonl',
  );
  const cases: GoldenCase[] = readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GoldenCase);

  it('golden set 至少 50 条', () => {
    expect(cases.length).toBeGreaterThanOrEqual(50);
  });

  it('选对率不低于 85%', () => {
    const failures: string[] = [];
    for (const item of cases) {
      const scored = METRICS.map((metric) => ({
        key: metric.key,
        score: scoreMetric(metric, item.question),
      })).toSorted((a, b) => b.score - a.score);
      const top = scored[0];
      const picked = top && top.score > 0 ? top.key : null;
      if (picked !== item.expectMetric) {
        failures.push(
          `${item.question} → ${picked ?? '无'}（期望 ${item.expectMetric ?? '无'}）`,
        );
      }
    }
    const accuracy = (cases.length - failures.length) / cases.length;
    if (failures.length > 0) {
      // 失败用例打出来，方便调同义词
      console.warn(`未命中 ${failures.length} 条：\n${failures.join('\n')}`);
    }
    expect(accuracy).toBeGreaterThanOrEqual(0.85);
  });
});
