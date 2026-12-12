/**
 * 披露控制：小样本抑制。
 *
 * 统计结果按「涉及多少个不同主体」判定是否可展示：分组人数低于阈值就隐藏，
 * 并且只隐藏一个分组时会再补藏一个可见分组（互补抑制），避免拿总量相减
 * 反推出被隐藏的值。阈值来自取数表策略，不提供后台可关闭的开关。
 */

/** 参与披露判定的分组行 */
export interface SubjectCountedRow {
  /** 分组内不同主体数（去重人数 / 操作人数） */
  subjects: number;
  /** 指标值 */
  value: number;
}

/** 抑制结果 */
export interface SuppressionResult<T extends SubjectCountedRow> {
  /** 可以展示的分组 */
  rows: T[];
  /** 被隐藏的分组数，含互补抑制 */
  suppressedCount: number;
}

/**
 * 隐藏小样本分组，并做互补抑制。
 *
 * @param rows 分组结果
 * @param minCellSize 阈值，<=0 表示不做披露控制
 */
export function suppressSmallCells<T extends SubjectCountedRow>(
  rows: T[],
  minCellSize: number,
): SuppressionResult<T> {
  if (minCellSize <= 0 || rows.length === 0) {
    return { rows, suppressedCount: 0 };
  }

  const hidden = rows.map((row) => row.subjects < minCellSize);
  let hiddenCount = hidden.filter(Boolean).length;
  if (hiddenCount === 0) return { rows, suppressedCount: 0 };

  // 互补抑制：只藏一个分组时，总量减其余可见分组即可反推出它。
  // 再藏掉最小的可见分组，让被隐藏部分至少有两个未知数。
  if (hiddenCount === 1 && rows.length > 1) {
    let smallestIndex = -1;
    let smallestValue = Number.POSITIVE_INFINITY;
    rows.forEach((row, index) => {
      if (hidden[index]) return;
      if (row.value < smallestValue) {
        smallestIndex = index;
        smallestValue = row.value;
      }
    });
    if (smallestIndex >= 0) {
      hidden[smallestIndex] = true;
      hiddenCount += 1;
    }
  }

  return {
    rows: rows.filter((_, index) => !hidden[index]),
    suppressedCount: hiddenCount,
  };
}

/**
 * 总量是否也要隐藏：总量本身涉及的主体数低于阈值时，展示总量等于
 * 展示一个小样本，必须一并隐藏。
 *
 * @param subjects 总量涉及的不同主体数
 * @param minCellSize 阈值
 */
export function shouldSuppressTotal(
  subjects: number,
  minCellSize: number,
): boolean {
  return minCellSize > 0 && subjects < minCellSize;
}

/**
 * 分组隐藏时给模型 / 用户的说明。
 *
 * @param suppressedCount 隐藏的分组数
 * @param minCellSize 阈值
 */
export function disclosureNote(
  suppressedCount: number,
  minCellSize: number,
): string {
  if (suppressedCount <= 0 || minCellSize <= 0) return '';
  return `按披露策略，涉及人数少于 ${minCellSize} 人的 ${suppressedCount} 个分组未展示`;
}

/**
 * 总量隐藏时的说明。
 *
 * @param minCellSize 阈值
 */
export function totalDisclosureNote(minCellSize: number): string {
  return `按披露策略，该范围涉及人数少于 ${minCellSize} 人，未返回数值`;
}
