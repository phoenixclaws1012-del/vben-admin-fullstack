import {
  disclosureNote,
  shouldSuppressTotal,
  suppressSmallCells,
  totalDisclosureNote,
} from './metric-disclosure';

/** 造一行分组结果 */
function row(subjects: number, value: number) {
  return { dimension: `d${value}`, subjects, value };
}

describe('披露控制：小样本抑制', () => {
  it('阈值为 0 时原样返回，不做披露控制', () => {
    const rows = [row(1, 10), row(2, 20)];
    const result = suppressSmallCells(rows, 0);
    expect(result.rows).toEqual(rows);
    expect(result.suppressedCount).toBe(0);
  });

  it('全部分组达到阈值时不隐藏', () => {
    const result = suppressSmallCells([row(5, 10), row(8, 20)], 5);
    expect(result.rows).toHaveLength(2);
    expect(result.suppressedCount).toBe(0);
  });

  it('单个分组样本不足且没有其他分组时，隐藏该分组', () => {
    const result = suppressSmallCells([row(4, 10)], 5);
    expect(result.rows).toEqual([]);
    expect(result.suppressedCount).toBe(1);
  });

  it('分组值刚好等于阈值时可见（阈值为「少于」）', () => {
    const result = suppressSmallCells([row(5, 10)], 5);
    expect(result.rows).toHaveLength(1);
    expect(result.suppressedCount).toBe(0);
  });

  it('只隐藏一个分组时补藏最小的可见分组，防止总量相减反推', () => {
    const result = suppressSmallCells([row(2, 1), row(10, 5), row(20, 9)], 5);
    expect(result.rows.map((item) => item.dimension)).toEqual(['d9']);
    expect(result.suppressedCount).toBe(2);
  });

  it('已有两个及以上分组被隐藏时不再额外抑制', () => {
    const result = suppressSmallCells(
      [row(2, 1), row(3, 5), row(20, 9), row(30, 12)],
      5,
    );
    expect(result.rows.map((item) => item.value)).toEqual([9, 12]);
    expect(result.suppressedCount).toBe(2);
  });

  it('互补抑制按指标值挑最小，值相同的行不会重复计数', () => {
    const result = suppressSmallCells([row(1, 7), row(10, 7), row(20, 7)], 5);
    // 补藏一个最小可见分组后，仍至少保留一个可见分组
    expect(result.rows).toHaveLength(1);
    expect(result.suppressedCount).toBe(2);
  });

  it('空结果不产生抑制计数', () => {
    expect(suppressSmallCells([], 5)).toEqual({
      rows: [],
      suppressedCount: 0,
    });
  });
});

describe('披露控制：总量', () => {
  it('总量主体数低于阈值时隐藏', () => {
    expect(shouldSuppressTotal(4, 5)).toBe(true);
    expect(shouldSuppressTotal(0, 5)).toBe(true);
  });

  it('达到阈值或关闭披露控制时不隐藏', () => {
    expect(shouldSuppressTotal(5, 5)).toBe(false);
    expect(shouldSuppressTotal(1, 0)).toBe(false);
  });
});

describe('披露控制：说明文案', () => {
  it('分组说明只提人数与个数，不含具体值', () => {
    const note = disclosureNote(2, 5);
    expect(note).toContain('少于 5 人');
    expect(note).toContain('2 个分组');
  });

  it('没有隐藏分组时不输出说明', () => {
    expect(disclosureNote(0, 5)).toBe('');
    expect(disclosureNote(2, 0)).toBe('');
  });

  it('总量说明说明未返回数值', () => {
    expect(totalDisclosureNote(5)).toContain('未返回数值');
  });
});
