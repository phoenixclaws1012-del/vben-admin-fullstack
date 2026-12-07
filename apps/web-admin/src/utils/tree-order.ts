/** 排序变更项 */
export interface TreeOrderChange {
  id: string;
  sort: number;
}

/**
 * 把树摊平成父子顺序的列表，并移除 children 字段。
 *
 * vxe-table 的 transform 树模式要求平铺数据，拖拽排序也依赖该模式。
 *
 * @param nodes 树节点
 * @param childrenField 子节点字段名
 */
export function flattenTree<T>(nodes: T[], childrenField = 'children'): T[] {
  const result: T[] = [];
  for (const node of nodes) {
    const raw = node as Record<string, unknown>;
    const children = raw[childrenField];
    const rest = Object.fromEntries(
      Object.entries(raw).filter(([key]) => key !== childrenField),
    );
    result.push(rest as T);
    if (Array.isArray(children) && children.length > 0) {
      result.push(...flattenTree(children as T[], childrenField));
    }
  }
  return result;
}

/**
 * 按平铺列表中的同级顺序重新计算 sort（10、20、30…）。
 *
 * @param rows 平铺后的行数据
 * @param parentField 上级字段名
 * @param changes 累积的变更项
 */
export function collectFlatOrderChanges(
  rows: unknown[],
  parentField = 'pid',
  changes: TreeOrderChange[] = [],
): TreeOrderChange[] {
  const groups = new Map<string, unknown[]>();
  for (const row of rows) {
    const raw = row as Record<string, unknown>;
    const parent = raw[parentField];
    const key =
      typeof parent === 'string' || typeof parent === 'number'
        ? String(parent)
        : '';
    const list = groups.get(key);
    if (list) {
      list.push(row);
    } else {
      groups.set(key, [row]);
    }
  }
  for (const list of groups.values()) {
    list.forEach((row, index) => {
      const raw = row as Record<string, unknown>;
      const sort = (index + 1) * 10;
      if (Number(raw.sort ?? 0) !== sort) {
        changes.push({ id: String(raw.id), sort });
      }
    });
  }
  return changes;
}
