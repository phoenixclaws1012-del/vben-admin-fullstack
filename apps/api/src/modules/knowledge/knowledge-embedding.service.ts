import { OpenAIEmbeddings } from '@langchain/openai';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AgentModelResolverService } from '../agent/model/model-resolver.service';

/** 知识库向量维度，必须与 `kb_chunk.embedding vector(1024)` 一致 */
export const KNOWLEDGE_EMBEDDING_DIM = 1024;

/** 查询向量缓存上限，超出按最久未用淘汰 */
const QUERY_CACHE_MAX_ENTRIES = 500;

/** 查询向量缓存有效期 */
const QUERY_CACHE_TTL_MS = 30 * 60 * 1000;

/** 缓存的查询向量 */
interface QueryVectorEntry {
  /** 写入时间，用于 TTL */
  createdAt: number;
  /** 1024 维向量 */
  vector: number[];
}

/**
 * 归一化问题文本。
 *
 * 全角转半角、合并空白、英文小写，同义不同写法落到同一个缓存键上。
 *
 * @param text 问题
 */
function normalizeQueryText(text: string) {
  return text.normalize('NFKC').replaceAll(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * 知识库 embedding。
 *
 * 复用模型配置里 `capabilities.embedding=true` 的启用模型和供应商密钥，
 * 走 LangChain `OpenAIEmbeddings`（OpenAI 兼容的 `/embeddings` 接口）。
 * 返回维度不是 1024 直接失败，不允许把不同维度的向量写进同一个知识库。
 */
@Injectable()
export class KnowledgeEmbeddingService {
  private readonly logger = new Logger(KnowledgeEmbeddingService.name);

  /**
   * 查询向量缓存。
   *
   * 进程内 LRU：键是归一化后的问题文本，只缓存单条查询，
   * 文档切片批量向量化不进缓存。Map 的插入顺序当作 LRU 顺序，
   * 命中时重新插入到队尾。
   */
  private readonly queryCache = new Map<string, QueryVectorEntry>();

  constructor(
    private readonly resolver: AgentModelResolverService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 单批向量生成。
   *
   * @param texts 切片正文
   */
  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const endpoint = await this.resolver.resolveEmbeddingEndpoint();
    const timeoutMs = Math.max(
      1000,
      Number(this.config.get('AGENT_KNOWLEDGE_EMBED_TIMEOUT_MS', 20_000)),
    );
    const embeddings = new OpenAIEmbeddings({
      apiKey: endpoint.apiKey,
      batchSize: Math.max(1, Math.min(32, texts.length)),
      configuration: {
        baseURL: endpoint.baseUrl.replace(/\/+$/, ''),
        maxRetries: endpoint.maxRetries,
      },
      model: endpoint.modelId,
      timeout: timeoutMs,
    });

    try {
      const vectors = await embeddings.embedDocuments(texts);
      return this.normalize(vectors, texts.length);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`向量模型调用失败：${detail.slice(0, 240)}`);
      throw new ServiceUnavailableException('向量模型调用失败，请稍后重试');
    }
  }

  /**
   * 批量生成向量。
   *
   * @param texts 切片正文
   * @param batchSize 单批条数，默认 8
   */
  async embedInBatches(texts: string[], batchSize = 8): Promise<number[][]> {
    const result: number[][] = [];
    const size = Math.max(1, Math.min(32, batchSize));
    for (let index = 0; index < texts.length; index += size) {
      result.push(...(await this.embed(texts.slice(index, index + size))));
    }
    return result;
  }

  /**
   * 查询向量：同一问句在 TTL 内只真实调用一次外部接口。
   *
   * 检索时用户经常连着追问同一句话，每打一次都过一次外部 embedding
   * 既是延迟也是配额。这里按归一化文本缓存，命中直接返回。
   *
   * @param text 检索问题
   */
  async embedQuery(text: string): Promise<number[]> {
    const key = normalizeQueryText(text);
    if (!key) return [];
    const now = Date.now();
    const cached = this.queryCache.get(key);
    if (cached && now - cached.createdAt < QUERY_CACHE_TTL_MS) {
      // 刷新 LRU 顺序
      this.queryCache.delete(key);
      this.queryCache.set(key, cached);
      return cached.vector;
    }
    if (cached) this.queryCache.delete(key);

    const [vector] = await this.embed([text]);
    if (!vector) return [];
    this.queryCache.set(key, { createdAt: now, vector });
    while (this.queryCache.size > QUERY_CACHE_MAX_ENTRIES) {
      const oldest = this.queryCache.keys().next().value;
      if (oldest === undefined) break;
      this.queryCache.delete(oldest);
    }
    return vector;
  }

  /**
   * 清空查询向量缓存。
   *
   * 文档重建、切片变更后调用，避免旧向量继续命中。
   */
  invalidateQueryCache() {
    this.queryCache.clear();
  }

  /**
   * 校验并整理供应商返回。
   *
   * @param vectors 向量数组
   * @param expected 期望条数
   */
  private normalize(vectors: number[][], expected: number): number[][] {
    if (vectors.length !== expected) {
      throw new ServiceUnavailableException(
        `向量模型返回条数异常：期望 ${expected}，实际 ${vectors.length}`,
      );
    }
    return vectors.map((vector, index) => {
      if (!Array.isArray(vector) || vector.length !== KNOWLEDGE_EMBEDDING_DIM) {
        const actual = Array.isArray(vector) ? vector.length : 0;
        throw new ServiceUnavailableException(
          `向量维度不匹配：知识库需要 ${KNOWLEDGE_EMBEDDING_DIM}，模型返回 ${actual}`,
        );
      }
      if (!vector.every((value) => typeof value === 'number')) {
        throw new ServiceUnavailableException(
          `向量第 ${index + 1} 条包含非数字值`,
        );
      }
      return vector;
    });
  }
}
