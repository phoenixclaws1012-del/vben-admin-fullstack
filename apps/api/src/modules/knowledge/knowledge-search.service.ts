import type { AuthUser } from '../../common/current-user.decorator';

import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { KnowledgeAclService } from './knowledge-acl.service';
import { KnowledgeEmbeddingService } from './knowledge-embedding.service';
import { KnowledgeQueryExpandService } from './knowledge-query-expand.service';

/** 向量召回最低相似度默认值，低于该值按未命中处理 */
export const KNOWLEDGE_MIN_VECTOR_SCORE = 0.4;

/**
 * 读取向量召回阈值。
 *
 * 不同 embedding 模型的相似度分布差异很大，阈值允许用
 * `KNOWLEDGE_MIN_VECTOR_SCORE` 覆盖，评测脚本据此做对比实验。
 */
export function resolveMinVectorScore() {
  const raw = Number(process.env.KNOWLEDGE_MIN_VECTOR_SCORE);
  if (!Number.isFinite(raw) || raw <= 0 || raw >= 1) {
    return KNOWLEDGE_MIN_VECTOR_SCORE;
  }
  return raw;
}

/**
 * 字面召回的最低 word_similarity。
 *
 * 用 `similarity()` 时整句问句的分母是 query 全部 trigram，
 * 中文长问句与长段落的重合会被稀释到 0.02 级别，等于没有字面召回。
 * `strict_word_similarity()` 在文档里找与 query 最匹配的连续整词片段：
 * 实测「质保期内一般故障多久响应」对合同块 0.233，而「公司股票代码是多少」
 * 对任何块最高只有 0.111，取 0.15 能捞回前者又不会把后者当命中。
 */
const LEXICAL_MIN_WORD_SIMILARITY = 0.15;

/**
 * 单个命中回带章节上下文后的正文预算（含命中块本身）。
 *
 * 200 token 的切片适合算相似度，但直接交给模型容易缺上下文：
 * 前一句「违约方应……」在上一块、后一句在下一块。命中后按章节补齐到
 * 700 token，相当于 ParentDocumentRetriever 的 small-to-big。
 */
const PARENT_MAX_TOKENS = 700;

/** 一次检索回带章节上下文后的正文总预算 */
const PARENT_TOTAL_TOKENS = 3200;

/** 检索命中的切片 */
export interface KnowledgeSearchHit {
  /** 切片 ID */
  chunkId: string;
  /** 切片正文，可能已回带同章节上下文 */
  content: string;
  /** 命中块本身的正文，用于引用摘要与高亮定位 */
  matchedContent: string;
  /** 是否回带了同章节上下文 */
  expanded: boolean;
  /** 所属文档 ID */
  documentId: string;
  /** 文档标题 */
  docTitle: string;
  /** 章节路径 */
  headingPath: null | string;
  /** 页码起点 */
  pageFrom: null | number;
  /** 页码终点 */
  pageTo: null | number;
  /** 融合后的分数 */
  score: number;
  /** 文档内顺序 */
  seq: number;
  /** 估算 token 数 */
  tokenCount: number;
  /** 向量相似度，仅用于召回阈值 */
  vectorScore?: number;
}

/** 单路召回的原始行 */
interface SearchRow {
  chunkId: string;
  content: string;
  documentId: string;
  docTitle: string;
  headingPath: null | string;
  pageFrom: null | number;
  pageTo: null | number;
  seq: number;
  tokenCount: number;
  vectorScore?: number;
}

/** 单次检索入参 */
export interface KnowledgeSearchInput {
  /** 检索问题 */
  query: string;
  /** 返回条数，3–5 */
  topK?: number;
}

/**
 * 知识库检索。
 *
 * 向量召回与 pg_trgm 子串召回各取一批，再用 RRF 融合去重。
 * 两路都在 SQL 里先做 ACL 过滤，不把不可见文档取回内存。
 */
@Injectable()
export class KnowledgeSearchService {
  private readonly logger = new Logger(KnowledgeSearchService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly acl: KnowledgeAclService,
    private readonly embedding: KnowledgeEmbeddingService,
    private readonly expander?: KnowledgeQueryExpandService,
  ) {}

  /**
   * 检索当前用户可见的知识切片。
   *
   * @param input 检索入参
   * @param user 当前用户
   */
  async search(
    input: KnowledgeSearchInput,
    user: AuthUser,
  ): Promise<KnowledgeSearchHit[]> {
    const query = input.query.trim().slice(0, 500);
    if (!query) return [];
    const topK = Math.min(5, Math.max(3, Math.trunc(input.topK ?? 4)));

    const clause = await this.acl.buildClause(user, 2);
    const limit = topK * 4;

    // 扩展和原句检索同时发，避免串行多等一次模型；
    // 扩展失败只是少一路召回，不影响原句检索结果。
    let lexicalFailed = false;
    let vectorFailed = false;
    const [variants, vectorRows, lexicalRows] = await Promise.all([
      this.expander?.expand(query).catch(() => []) ?? [],
      this.vectorSearch(query, clause, limit).catch((error) => {
        // 向量路失败可能只是外部 embedding 超时，先记下来：
        // 如果最后一条都没召回，不能把「服务不可用」伪装成「没找到」。
        vectorFailed = true;
        this.logger.warn(`知识库向量召回失败：${this.safeMessage(error)}`);
        return [];
      }),
      this.lexicalSearch(query, clause, limit).catch((error) => {
        lexicalFailed = true;
        this.logger.warn(`知识库字面召回失败：${this.safeMessage(error)}`);
        return [];
      }),
    ]);

    const extraRounds: MergeRound[] = [];
    for (const variant of variants) {
      const [extraVector, extraLexical] = await Promise.all([
        this.vectorSearch(variant, clause, limit).catch(() => []),
        this.lexicalSearch(variant, clause, limit).catch(() => []),
      ]);
      if (extraVector.length === 0 && extraLexical.length === 0) continue;
      extraRounds.push({ lexicalRows: extraLexical, vectorRows: extraVector });
    }

    const hits = await this.expandToParents(
      mergeKnowledgeHits(vectorRows, lexicalRows, topK, extraRounds),
    );

    // 两路里任意一路是因为异常没结果时，空结果不等于「没有相关资料」。
    // 直接抛 503，让工具层给用户「稍后重试」而不是「没找到」。
    if (hits.length === 0 && (vectorFailed || lexicalFailed)) {
      throw new ServiceUnavailableException('知识库检索暂时不可用，请稍后重试');
    }
    return hits;
  }

  /**
   * 命中切片按所属章节回带上下文。
   *
   * 200 token 的小块负责「算得准」，回带后的章节负责「读得懂」：
   * 同 `heading_path` 的切片视为同一小节的兄弟块，从命中块向两侧扩到
   * 单块 700 token、整体 3200 token 为止。同一小节有多块命中时只保留
   * 分数最高的一条，避免几份几乎一样的上下文挤满结果。
   *
   * @param hits RRF 融合后的命中
   */
  private async expandToParents(
    hits: KnowledgeSearchHit[],
  ): Promise<KnowledgeSearchHit[]> {
    if (hits.length === 0) return hits;

    const docIds = [...new Set(hits.map((hit) => hit.documentId))];
    const rows: Record<string, unknown>[] = await this.dataSource
      .query(
        `SELECT c.document_id AS "documentId", c.id AS "chunkId", c.seq,
                c.heading_path AS "headingPath", c.content,
                c.token_count AS "tokenCount"
         FROM "kb_chunk" c
         WHERE c.document_id = ANY($1::bigint[])
         ORDER BY c.document_id ASC, c.seq ASC`,
        [docIds],
      )
      .catch((error) => {
        // 回带失败只是少上下文，不影响已召回的命中块。
        this.logger.warn(`知识切片章节回带失败：${this.safeMessage(error)}`);
        return [] as Record<string, unknown>[];
      });
    if (rows.length === 0) return hits;

    const groups = new Map<string, SiblingChunk[]>();
    for (const row of rows) {
      const item: SiblingChunk = {
        chunkId: toText(row.chunkId),
        content: toText(row.content),
        seq: Number(row.seq ?? 0),
        tokenCount: Number(row.tokenCount ?? 0),
      };
      const key = sectionKey(toText(row.documentId), toText(row.headingPath));
      const list = groups.get(key);
      if (list) list.push(item);
      else groups.set(key, [item]);
    }

    const output: KnowledgeSearchHit[] = [];
    const used = new Set<string>();
    let usedTokens = 0;
    for (const hit of hits) {
      const key = sectionKey(hit.documentId, hit.headingPath ?? '');
      if (used.has(key)) continue;
      const remaining = PARENT_TOTAL_TOKENS - usedTokens;
      if (remaining <= 0) break;
      used.add(key);
      output.push(
        expandHit(
          hit,
          groups.get(key) ?? [],
          Math.min(PARENT_MAX_TOKENS, remaining),
        ),
      );
      usedTokens += output.at(-1)?.tokenCount ?? hit.tokenCount;
    }
    return output;
  }

  /**
   * 字面召回，走 pg_trgm 的 GIN 索引。
   *
   * @param query 问题
   * @param clause ACL
   * @param limit 条数
   */
  private async lexicalSearch(
    query: string,
    clause: { params: (string | string[])[]; sql: string },
    limit: number,
  ): Promise<SearchRow[]> {
    const params: unknown[] = [query, ...clause.params, limit];
    const rows = await this.dataSource.query(
      `SELECT c.id AS "chunkId", c.document_id AS "documentId",
              c.seq, c.heading_path AS "headingPath", c.content,
              c.token_count AS "tokenCount", c.page_from AS "pageFrom",
              c.page_to AS "pageTo", d.title AS "docTitle"
       FROM "kb_chunk" c
       INNER JOIN "kb_document" d ON d.id = c.document_id
       WHERE d.deleted_at IS NULL AND d.status = 'ready' AND ${clause.sql}
         AND (c.content ILIKE '%' || $1 || '%' OR c.content % $1
              OR strict_word_similarity($1, c.content) >= ${LEXICAL_MIN_WORD_SIMILARITY})
       ORDER BY strict_word_similarity($1, c.content) DESC, c.id ASC
       LIMIT $${params.length}`,
      params,
    );
    return rows.map((row: Record<string, unknown>) => toSearchRow(row));
  }

  /**
   * 只保留可读原因。
   *
   * @param error 异常
   */
  private safeMessage(error: unknown): string {
    return error instanceof Error ? error.message.slice(0, 200) : '未知错误';
  }

  /**
   * 向量召回。
   *
   * @param query 问题
   * @param clause ACL
   * @param limit 条数
   */
  private async vectorSearch(
    query: string,
    clause: { params: (string | string[])[]; sql: string },
    limit: number,
  ): Promise<SearchRow[]> {
    const vector = await this.embedding.embedQuery(query);
    if (!vector || vector.length === 0) return [];
    const params: unknown[] = [
      `[${vector.join(',')}]`,
      ...clause.params,
      limit,
    ];
    const rows = await this.dataSource.query(
      `SELECT c.id AS "chunkId", c.document_id AS "documentId",
              c.seq, c.heading_path AS "headingPath", c.content,
              c.token_count AS "tokenCount", c.page_from AS "pageFrom",
              c.page_to AS "pageTo", d.title AS "docTitle",
              1 - (c.embedding <=> $1::vector) AS "vectorScore"
       FROM "kb_chunk" c
       INNER JOIN "kb_document" d ON d.id = c.document_id
       WHERE d.deleted_at IS NULL AND d.status = 'ready' AND ${clause.sql}
       ORDER BY c.embedding <=> $1::vector
       LIMIT $${params.length}`,
      params,
    );
    const mapped: SearchRow[] = rows.map((row: Record<string, unknown>) =>
      toSearchRow(row),
    );
    const minScore = resolveMinVectorScore();
    return mapped.filter((row) => (row.vectorScore ?? 0) >= minScore);
  }
}

/** 额外一轮召回的原始行，来自查询扩展 */ export interface MergeRound {
  /** 该轮字面召回 */
  lexicalRows: SearchRow[];
  /** 该轮向量召回 */
  vectorRows: SearchRow[];
}

/**
 * 多路结果做 RRF 融合，按 chunkId 去重。
 *
 * @param vectorRows 原句向量召回
 * @param lexicalRows 原句字面召回
 * @param topK 返回条数
 * @param extraRounds 查询扩展产生的额外召回轮次
 */
export function mergeKnowledgeHits(
  vectorRows: SearchRow[],
  lexicalRows: SearchRow[],
  topK: number,
  extraRounds: MergeRound[] = [],
): KnowledgeSearchHit[] {
  const merged = new Map<
    string,
    KnowledgeSearchHit & { lexicalScore: number; vectorScore: number }
  >();
  const add = (rows: SearchRow[], kind: 'lexical' | 'vector') => {
    for (const [index, row] of rows.entries()) {
      const current = merged.get(row.chunkId) ?? {
        ...row,
        expanded: false,
        lexicalScore: 0,
        matchedContent: row.content,
        score: 0,
        vectorScore: row.vectorScore ?? 0,
      };
      const rrf = 1 / (60 + index + 1);
      if (kind === 'vector') {
        current.vectorScore = Math.max(
          current.vectorScore,
          row.vectorScore ?? 0,
        );
      } else {
        current.lexicalScore += rrf;
      }
      current.score += rrf;
      merged.set(row.chunkId, current);
    }
  };
  add(vectorRows, 'vector');
  add(lexicalRows, 'lexical');
  for (const round of extraRounds) {
    add(round.vectorRows, 'vector');
    add(round.lexicalRows, 'lexical');
  }

  // 融合分相同（常见于两路各命中一次的平票）时按向量分兜底，
  // 再按 chunkId 稳定排序，避免同一问题多次检索返回顺序漂移。
  const sorted = [...merged.values()].toSorted(
    (a, b) =>
      b.score - a.score ||
      b.vectorScore - a.vectorScore ||
      Number(a.chunkId) - Number(b.chunkId),
  );

  const output: KnowledgeSearchHit[] = [];
  let usedTokens = 0;
  const maxTokens = 2000;
  for (const item of sorted) {
    if (output.length >= topK) break;
    const remaining = maxTokens - usedTokens;
    if (remaining <= 0) break;

    // 单块超预算时截断，保证一次注入不超过 2000 token。
    const tokenCount = Math.min(item.tokenCount, remaining);
    const maxChars = Math.max(200, tokenCount * 4);
    const content =
      item.content.length > maxChars
        ? `${item.content.slice(0, maxChars)}…`
        : item.content;
    output.push({
      ...item,
      content,
      expanded: false,
      matchedContent: item.content,
      tokenCount,
    });
    usedTokens += tokenCount;
  }
  return output;
}

/** 回带用的兄弟切片 */
interface SiblingChunk {
  chunkId: string;
  content: string;
  seq: number;
  tokenCount: number;
}

/**
 * 章节分组键：同文档同 `heading_path` 即为同一小节。
 *
 * @param documentId 文档 ID
 * @param headingPath 章节路径，空串表示无标题正文
 */
function sectionKey(documentId: string, headingPath: string): string {
  return `${documentId}::${headingPath}`;
}

/**
 * 以命中块为锚，向两侧把同一小节的兄弟块拼回一段上下文。
 *
 * 先向后取（问题通常问「之后怎么做」），再向前补；命中块单独成块时
 * 结果与原来一致，只是多带 `matchedContent` 标记。
 *
 * @param hit 命中
 * @param siblings 同小节切片，按 seq 升序
 * @param budget 本次回带允许的 token 上限
 */
export function expandHit(
  hit: KnowledgeSearchHit,
  siblings: SiblingChunk[],
  budget: number,
): KnowledgeSearchHit {
  const anchor = siblings.findIndex((item) => item.chunkId === hit.chunkId);
  if (anchor === -1) return hit;

  const picked = [siblings[anchor]];
  let used = picked[0].tokenCount;
  const take = (item: SiblingChunk) => {
    if (used + item.tokenCount > budget) return false;
    picked.push(item);
    used += item.tokenCount;
    return true;
  };
  for (let i = anchor + 1; i < siblings.length; i += 1) {
    if (!take(siblings[i])) break;
  }
  for (let i = anchor - 1; i >= 0; i -= 1) {
    if (!take(siblings[i])) break;
  }
  if (picked.length === 1) return hit;

  picked.sort((a, b) => a.seq - b.seq);
  return {
    ...hit,
    content: picked.map((item) => item.content).join('\n\n'),
    expanded: true,
    tokenCount: used,
  };
}

/**
 * 数据库行转为命中。
 *
 * @param row 原始行
 */
function toSearchRow(row: Record<string, unknown>): SearchRow {
  const headingPath = toText(row.headingPath);
  return {
    chunkId: toText(row.chunkId),
    content: toText(row.content),
    documentId: toText(row.documentId),
    docTitle: toText(row.docTitle, '未命名文档'),
    headingPath: headingPath || null,
    pageFrom: row.pageFrom === null ? null : Number(row.pageFrom),
    pageTo: row.pageTo === null ? null : Number(row.pageTo),
    seq: Number(row.seq ?? 0),
    tokenCount: Number(row.tokenCount ?? 0),
    vectorScore:
      row.vectorScore === undefined ? undefined : Number(row.vectorScore),
  };
}

/**
 * 只接受字符串和数字，避免把数据库对象转成 `[object Object]`。
 *
 * @param value 原始值
 * @param fallback 兜底文案
 */
function toText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
}
