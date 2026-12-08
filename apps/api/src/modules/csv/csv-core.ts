/** UTF-8 BOM，需要从首行额度里剔除 */
const BOM_BYTES = Buffer.from('\uFEFF', 'utf8');

/** 回车字节（'\r'） */
const CR = 13;

/** 换行字节（'\n'） */
const LF = 10;

/** 单行最大字节数，超过视为异常数据在入队前拒绝 */
export const CSV_MAX_LINE_BYTES = 16 * 1024;

/** 超长行的位置与字节数 */
export interface CsvOversizedLine {
  /** 该行实际字节数 */
  bytes: number;
  /** 行号，从 1 开始 */
  line: number;
}

/**
 * 在原始字节里查找第一段超长物理行。
 *
 * 按 `\r` / `\n` 切行，只统计字节数、不解析引号，因此引号内的换行
 * 也会被当作行边界——这正是“单行过长”要拦的情况。文件仍在内存中，
 * 扫描不额外分配整份文本。
 *
 * @param buffer 上传文件内容
 * @param maxBytes 单行字节上限
 */
export function findOversizedLine(
  buffer: Buffer,
  maxBytes = CSV_MAX_LINE_BYTES,
): CsvOversizedLine | null {
  let bytes = 0;
  let line = 1;
  let index = 0;
  // 跳过 UTF-8 BOM，避免占用首行额度
  if (buffer.subarray(0, BOM_BYTES.length).equals(BOM_BYTES)) {
    index = BOM_BYTES.length;
  }
  for (; index < buffer.length; index += 1) {
    const byte = buffer[index];
    if (byte === CR || byte === LF) {
      if (bytes > maxBytes) return { bytes, line };
      bytes = 0;
      line += 1;
      if (byte === CR && buffer[index + 1] === LF) index += 1;
      continue;
    }
    bytes += 1;
  }
  if (bytes > maxBytes) return { bytes, line };
  return null;
}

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
 * 分块 CSV 行解析器。
 *
 * 用于大文件边读边解析：调用方按块 `push` 文本，解析器保留跨块的
 * 引号、转义和 CRLF 状态，只返回已经完整的行，避免一次性持有整份文本。
 */
export class CsvRowParser {
  /** 是否已处理过 BOM */
  private bomHandled = false;

  /** 当前单元格 */
  private cell = '';

  /** 引号内遇到 `"` 后等待下一个字符判断是否为转义 */
  private pendingQuote = false;

  /** 是否在引号内 */
  private quoted = false;

  /** 当前行 */
  private row: string[] = [];

  /** 上一块以 `\r` 结尾，下一块开头的 `\n` 需要吞掉 */
  private skipLF = false;

  /**
   * 结束解析，返回最后一行（文件末尾没有换行时）。
   */
  end(): string[][] {
    const rows: string[][] = [];
    this.pendingQuote = false;
    this.quoted = false;
    if (this.cell !== '' || this.row.length > 0) this.flushRow(rows);
    return rows;
  }

  /**
   * 追加一块文本，返回本次解析出的完整行。
   *
   * @param chunk 文本块
   */
  push(chunk: string): string[][] {
    const rows: string[][] = [];
    for (let index = 0; index < chunk.length; index += 1) {
      const char = chunk[index];
      if (!this.bomHandled) {
        this.bomHandled = true;
        if (char === '\uFEFF') continue;
      }
      if (this.pendingQuote) {
        this.pendingQuote = false;
        if (char === '"') {
          this.cell += '"';
          continue;
        }
        this.quoted = false;
      }
      if (this.quoted) {
        if (char === '"') {
          this.pendingQuote = true;
        } else {
          this.cell += char;
        }
        continue;
      }
      if (char === '"') {
        this.quoted = true;
        this.skipLF = false;
        continue;
      }
      if (char === ',') {
        this.row.push(this.cell);
        this.cell = '';
        this.skipLF = false;
        continue;
      }
      if (char === '\r' || char === '\n') {
        if (char === '\n' && this.skipLF) {
          this.skipLF = false;
          continue;
        }
        this.flushRow(rows);
        this.skipLF = char === '\r';
        continue;
      }
      this.cell += char;
      this.skipLF = false;
    }
    return rows;
  }

  /** 收尾当前行，空行丢弃 */
  private flushRow(rows: string[][]) {
    this.row.push(this.cell);
    this.cell = '';
    if (this.row.some((value) => value.trim() !== '')) rows.push(this.row);
    this.row = [];
  }
}

/**
 * 解析 CSV 文本，支持双引号包裹、转义双引号和单元格内换行。
 *
 * 全空行会被丢弃，避免文件末尾换行产生空记录。
 *
 * @param text CSV 文本
 */
export function parseCsvText(text: string): string[][] {
  const parser = new CsvRowParser();
  return [...parser.push(text), ...parser.end()];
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
