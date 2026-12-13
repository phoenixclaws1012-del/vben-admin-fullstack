import {
  compileMetricExpression,
  compileMetricFilters,
} from './metric-expression';

describe('指标表达式编译', () => {
  it('count + * 编译为 COUNT(*)', () => {
    expect(
      compileMetricExpression({ aggregation: 'count', measure: '*' }),
    ).toBe('COUNT(*)');
  });

  it('count + 列名编译为带别名与引号的 COUNT', () => {
    expect(
      compileMetricExpression({ aggregation: 'count', measure: 'id' }),
    ).toBe('COUNT(t."id")');
  });

  it('去重计数 / 求和 / 平均使用真实度量列', () => {
    expect(
      compileMetricExpression({
        aggregation: 'count_distinct',
        measure: 'user_id',
      }),
    ).toBe('COUNT(DISTINCT t."user_id")');
    expect(
      compileMetricExpression({ aggregation: 'sum', measure: 'amount' }),
    ).toBe('SUM(t."amount")');
    expect(
      compileMetricExpression({ aggregation: 'avg', measure: 'amount' }),
    ).toBe('AVG(t."amount")');
  });

  it('非 count 聚合缺少度量列时拒绝', () => {
    expect(() =>
      compileMetricExpression({ aggregation: 'sum', measure: null }),
    ).toThrow(/缺少度量列/);
  });

  it('custom 不参与编译', () => {
    expect(() =>
      compileMetricExpression({ aggregation: 'custom', measure: null }),
    ).toThrow(/custom/);
  });

  it('非法列名被列名校验拦下', () => {
    expect(() =>
      compileMetricExpression({
        aggregation: 'sum',
        measure: 'amount; DROP TABLE sys_user',
      }),
    ).toThrow(/非法的列名/);
  });
});

describe('指标过滤条件编译', () => {
  it('没有条件时返回 TRUE，不产生参数', () => {
    expect(compileMetricFilters([], 4)).toEqual({ params: [], sql: 'TRUE' });
  });

  it('eq / gt 等比较按起始序号参数化', () => {
    const result = compileMetricFilters(
      [
        { column: 'status', op: 'eq', value: 0 },
        { column: 'amount', op: 'gt', value: 100 },
      ],
      4,
    );

    expect(result.sql).toBe('t."status" = $4 AND t."amount" > $5');
    expect(result.params).toEqual([0, 100]);
  });

  it('in 展开为多个占位参数', () => {
    const result = compileMetricFilters(
      [{ column: 'status', op: 'in', value: [0, 1] }],
      4,
    );

    expect(result.sql).toBe('t."status" IN ($4, $5)');
    expect(result.params).toEqual([0, 1]);
  });

  it('null 走 IS NULL / IS NOT NULL，不占用参数', () => {
    const result = compileMetricFilters(
      [
        { column: 'deleted_at', op: 'is_null' },
        { column: 'status', op: 'neq', value: null },
      ],
      4,
    );

    expect(result.sql).toBe(
      't."deleted_at" IS NULL AND t."status" IS NOT NULL',
    );
    expect(result.params).toEqual([]);
  });

  it('in 取值为空时拒绝', () => {
    expect(() =>
      compileMetricFilters([{ column: 'status', op: 'in', value: [] }], 4),
    ).toThrow(/in 取值不能为空/);
  });

  it('非法列名被拒绝', () => {
    expect(() =>
      compileMetricFilters(
        [{ column: 'status" OR 1=1 --', op: 'eq', value: 0 }],
        4,
      ),
    ).toThrow(/非法的列名/);
  });
});
