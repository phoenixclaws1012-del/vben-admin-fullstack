/**
 * 列表导出 CSV。
 *
 * 走浏览器 Blob，不新增后端接口；字段顺序与表格列一致。
 *
 * @param filename 文件名（不含扩展名）
 * @param columns 列定义
 * @param rows 数据
 */
export function exportCsv(
  filename: string,
  columns: { key: string; title: string }[],
  rows: Record<string, unknown>[],
): void {
  const header = columns.map((item) => item.title).join(',');
  const body = rows.map((row) =>
    columns.map((column) => cell(row[column.key])).join(','),
  );
  const blob = new Blob([`\uFEFF${[header, ...body].join('\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * 单元格转义。
 *
 * @param value 原始值
 */
function cell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return `"${String(value).replaceAll('"', '""')}"`;
  }
  return `"${JSON.stringify(value).replaceAll('"', '""')}"`;
}
