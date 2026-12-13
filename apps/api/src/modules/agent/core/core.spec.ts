import type { MetricDefinitionEntity } from '../entities/metric-definition.entity';

import { buildMetricSql } from '../../agent-tools/metric/metric-query.builder';
import { policyFor } from '../../agent-tools/metric/metric-scope-policy';
import { buildScopeFragment } from '../../agent-tools/metric/metric-scope-sql';
import {
  assertSafeExpression,
  assertSafeTable,
} from '../../agent-tools/metric/metric-sql.guard';
import { buildContext } from '../context/context-builder';
import { estimateTokens } from '../context/token-estimate';
import { verifyNumericProvenance } from '../runtime/numeric-provenance';

/**
 * Agent 核心纯函数测试。
 *
 * 这些逻辑决定上下文预算、数值可信度与 SQL 安全，
 * 不依赖数据库与模型网关，直接进 CI。
 */
describe('token 估算', () => {
  it('中文按字、英文按 4 字符', () => {
    expect(estimateTokens('你好世界')).toBe(4);
    expect(estimateTokens('abcdefgh')).toBe(2);
  });
});

describe('上下文组装', () => {
  it('超预算时丢弃最老轮次', () => {
    const history = Array.from({ length: 20 }, (_, index) => ({
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      text: `第${index}轮：${'数据'.repeat(80)}`,
    }));
    const built = buildContext({
      facts: {},
      history,
      memories: [],
      metricCatalog: 'new_users（新增用户数）',
      summary: null,
      systemPrompt: '你是统计助手',
      tokenBudget: 8000,
      toolCatalog: '- query_metric：取数',
    });
    expect(built.messages.length).toBeGreaterThan(0);
    expect(built.estimatedTokens).toBeLessThanOrEqual(8000);
    expect(built.trim.droppedTurns).toBeGreaterThan(0);
  });
});

describe('数值溯源', () => {
  it('工具输出里有才算可溯源', () => {
    expect(verifyNumericProvenance('本月新增 12 人', ['12']).ok).toBe(true);
    const result = verifyNumericProvenance('本月新增 12 人', ['13']);
    expect(result.ok).toBe(false);
    expect(result.unknown).toEqual(['12 人']);
  });
});

describe('sql 守卫', () => {
  it('拒绝多语句与危险关键字', () => {
    expect(() => assertSafeExpression('COUNT(*); DROP TABLE sys_user')).toThrow(
      /分号/,
    );
    expect(() => assertSafeExpression('SUM((SELECT 1))')).toThrow(
      /禁用 SQL 关键字/,
    );
    expect(() => assertSafeTable('pg_user')).toThrow(/白名单/);
  });

  it('允许白名单函数与过滤条件', () => {
    expect(() =>
      assertSafeExpression('COUNT(*) FILTER (WHERE status = 0)'),
    ).not.toThrow();
  });
});

describe('数据范围 SQL', () => {
  it('无部门权限时拼 FALSE', () => {
    const fragment = buildScopeFragment(
      policyFor('sys_user'),
      { all: false, deptIds: [], selfOnly: false, userId: 'u1' },
      1,
    );
    expect(fragment.sql).toBe('FALSE');
  });

  it('按部门拼接数组参数', () => {
    const fragment = buildScopeFragment(
      policyFor('sys_login_log'),
      { all: false, deptIds: ['d1'], selfOnly: false, userId: 'u1' },
      2,
    );
    expect(fragment.sql).toContain('u."dept_id" = ANY($2::text[])');
    expect(fragment.params).toEqual([['d1']]);
  });
});

describe('指标 SQL 组装', () => {
  const metric = {
    expression: 'COUNT(*)',
    key: 'new_users',
    sourceTable: 'sys_user',
    timeField: 'create_time',
  } as MetricDefinitionEntity;

  it('按用户时区分桶并强制 LIMIT', () => {
    const built = buildMetricSql({
      from: '2026-01-01',
      limit: 200,
      metric,
      scope: { all: true, deptIds: [], selfOnly: false, userId: 'u1' },
      timeZone: 'Asia/Shanghai',
      to: '2026-01-31',
    });
    expect(built.sql).toContain('AT TIME ZONE $3');
    expect(built.sql).toContain('LIMIT 200');
    expect(built.params).toEqual(['2026-01-01', '2026-01-31', 'Asia/Shanghai']);
  });
});
