import { Injectable } from '@nestjs/common';

/** 单个切片 */
export interface KnowledgeChunk {
  /** 正文，保留标题与段落换行 */
  content: string;
  /** 章节路径，例如 `2. 新增用户 > 2.1 表单` */
  headingPath: null | string;
  /** 文档内顺序，从 1 开始 */
  seq: number;
  /** 估算 token 数 */
  tokenCount: number;
}

/** 切片参数 */
export interface KnowledgeChunkOptions {
  /** 单块最大 token，默认 700，落在 500–800 区间 */
  maxTokens?: number;
  /** 相邻块重叠 token，默认 80，约 11% */
  overlapTokens?: number;
}

const DEFAULT_MAX_TOKENS = 700;
const DEFAULT_OVERLAP_TOKENS = 80;

/**
 * 粗略 token 估算。
 *
 * 中文按字计，非中文按 4 字符约 1 token；用于切块预算，
 * 不用于计费。最终 embedding 前仍以供应商返回为准。
 *
 * @param text 文本
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const cjk = text.match(/[\u4E00-\u9FFF]/g)?.length ?? 0;
  const rest = text.replaceAll(/[\u4E00-\u9FFF]/g, '').trim();
  return Math.ceil(cjk + rest.length / 4);
}

/**
 * 按标题与段落切块。
 *
 * Markdown 标题进入 `headingPath`，标题行本身也保留在正文里，
 * 方便召回后直接展示上下文。超长段落按句号/问号/感叹号继续拆。
 *
 * @param text 原始文本
 * @param options 切块参数
 */
export function chunkText(
  text: string,
  options: KnowledgeChunkOptions = {},
): KnowledgeChunk[] {
  const maxTokens = Math.max(
    120,
    Math.min(2000, options.maxTokens ?? DEFAULT_MAX_TOKENS),
  );
  const overlapTokens = Math.max(
    0,
    Math.min(maxTokens / 2, options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS),
  );
  const normalized = String(text ?? '')
    .replaceAll(/\r\n?/g, '\n')
    .replaceAll('\0', '')
    .trim();
  if (!normalized) return [];

  const chunks: KnowledgeChunk[] = [];
  const headings: string[] = [];
  let buffer: string[] = [];
  let bufferHeading: null | string = null;
  let bufferTokens = 0;
  let carry = '';

  const pushChunk = (content: string, headingPath: null | string) => {
    const value = content.trim();
    if (!value) return;
    chunks.push({
      content: value,
      headingPath,
      seq: chunks.length + 1,
      tokenCount: estimateTokens(value),
    });
  };

  const flush = () => {
    const content = buffer.join('\n\n').trim();
    if (!content) {
      buffer = [];
      bufferTokens = 0;
      return;
    }
    pushChunk(content, bufferHeading);
    carry = takeTail(content, overlapTokens);
    buffer = [];
    bufferTokens = 0;
  };

  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (heading) {
      // 标题变化时先收掉上一节，避免跨章节重叠。
      // 但上一节只有一行标题时不要收：H1 紧跟 H2 会切出纯标题的空壳切片，
      // 这类切片 token 极少却能与任何相关问题擦边命中，白白占用召回名额。
      if (buffer.length > 0 && !isHeadingOnly(buffer)) flush();
      buffer = [];
      carry = '';
      const level = heading[1]?.length ?? 1;
      headings.length = level - 1;
      headings[level - 1] = heading[2] ?? '';
      bufferHeading = headings.filter(Boolean).join(' > ') || null;
      buffer.push(line);
      bufferTokens = estimateTokens(line);
      continue;
    }

    const tokens = estimateTokens(line);
    if (tokens > maxTokens) {
      if (buffer.length > 0) flush();
      for (const part of splitLongLine(line, maxTokens)) {
        pushChunk(part, bufferHeading);
      }
      buffer = [];
      bufferTokens = 0;
      carry = '';
      continue;
    }

    if (buffer.length === 0 && carry) {
      buffer.push(carry);
      bufferTokens = estimateTokens(carry);
      carry = '';
    }
    if (bufferTokens + tokens > maxTokens && buffer.length > 0) {
      flush();
      if (carry) {
        buffer.push(carry);
        bufferTokens = estimateTokens(carry);
        carry = '';
      }
    }
    if (buffer.length === 0) {
      bufferHeading = headings.filter(Boolean).join(' > ') || null;
    }
    buffer.push(line);
    bufferTokens += tokens;
  }

  if (buffer.length > 0) flush();
  return chunks;
}

/**
 * 判断缓冲区是否只有标题行、没有正文。
 *
 * 用来跳过「H1 紧跟 H2」产生的纯标题块。
 *
 * @param buffer 待切分的行
 */
function isHeadingOnly(buffer: string[]): boolean {
  return buffer.length === 1 && /^#{1,6}\s+/.test((buffer[0] ?? '').trim());
}

/**
 * 取尾部若干段落作为重叠，最多不超过 overlapTokens。
 *
 * @param content 已切出的正文
 * @param overlapTokens 重叠预算
 */
function takeTail(content: string, overlapTokens: number): string {
  if (overlapTokens <= 0) return '';
  const paragraphs = content.split(/\n{2,}/);
  let tail = '';
  for (let index = paragraphs.length - 1; index >= 0; index -= 1) {
    const candidate = paragraphs[index] ?? '';
    const next = tail ? `${candidate}\n\n${tail}` : candidate;
    if (tail && estimateTokens(next) > overlapTokens) break;
    tail = next;
    if (estimateTokens(tail) >= overlapTokens) break;
  }
  return tail;
}

/**
 * 超长段落按句末标点拆；单句仍超长时按字符硬切。
 *
 * @param line 超长段落
 * @param maxTokens 单块预算
 */
function splitLongLine(line: string, maxTokens: number): string[] {
  const sentences = line
    .split(/(?<=[。！？!?；;])/)
    .map((item) => item.trim())
    .filter(Boolean);
  const parts: string[] = [];
  let current = '';
  for (const sentence of sentences.length > 0 ? sentences : [line]) {
    const next = current ? `${current}${sentence}` : sentence;
    if (estimateTokens(next) > maxTokens && current) {
      parts.push(current);
      current = sentence;
    } else if (estimateTokens(sentence) > maxTokens) {
      if (current) {
        parts.push(current);
        current = '';
      }
      const chunkSize = Math.max(80, maxTokens * 2);
      for (let index = 0; index < sentence.length; index += chunkSize) {
        parts.push(sentence.slice(index, index + chunkSize));
      }
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** 知识库切片服务 */
@Injectable()
export class KnowledgeChunkingService {
  /**
   * 切块入口。
   *
   * @param text 原始文本
   * @param options 参数
   */
  chunk(text: string, options?: KnowledgeChunkOptions): KnowledgeChunk[] {
    return chunkText(text, options);
  }
}
