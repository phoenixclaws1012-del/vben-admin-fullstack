/** CSV 单元格允许的类型 */
export type CsvCell = boolean | null | number | string | undefined;

/** UTF-8 BOM，Excel 识别中文 CSV 需要 */
export const CSV_BOM = '\uFEFF';

/** RFC 4180 行分隔符 */
const CRLF = '\r\n';

/** 需要加引号包裹的字符 */
const NEEDS_QUOTE = /[",\r\n]/;

/**
 * 单元格转义。
 *
 * 含逗号、引号、换行的内容整体加双引号，内部双引号成对转义。
 *
 * @param value 单元格内容
 */
export function escapeCsvCell(value: CsvCell): string {
  const text = value === null || value === undefined ? '' : String(value);
  return NEEDS_QUOTE.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * 把二维数组序列化为 CSV 文本。
 *
 * 首行由调用方决定是否为表头；空数组只返回 BOM。
 *
 * @param rows 行数据
 * @param options bom 为 false 时不写 BOM，用于流式追加
 */
export function serializeCsv(
  rows: CsvCell[][],
  options: { bom?: boolean } = {},
): string {
  const bom = options.bom === false ? '' : CSV_BOM;
  if (rows.length === 0) return bom;
  const lines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(','),
  );
  return `${bom}${lines.join(CRLF)}${CRLF}`;
}

/**
 * 解析 CSV 文本，支持双引号包裹、转义双引号和单元格内换行。
 *
 * 全空行会被丢弃，避免文件末尾换行产生空记录。
 *
 * @param text CSV 文本
 */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

/**
 * 统计 CSV 内容的数据行数（不含表头）。
 *
 * 按 RFC 4180 处理引号内的逗号与换行，导出的 CSV 首行固定为表头。
 *
 * @param content CSV 文本
 */
export function countCsvRows(content: string): number {
  let inQuotes = false;
  let inRow = false;
  let rows = 0;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (char === '"') {
      if (inQuotes && content[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      inRow = true;
      continue;
    }
    if (!inQuotes && (char === '\n' || char === '\r')) {
      if (inRow) rows += 1;
      inRow = false;
      if (char === '\r' && content[index + 1] === '\n') index += 1;
      continue;
    }
    if (char !== '\uFEFF') inRow = true;
  }
  if (inRow) rows += 1;
  return Math.max(0, rows - 1);
}
