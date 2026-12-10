import type { AgentModelProviderEntity } from '../agent-core/entities/agent-model-provider.entity';
import type { AgentModelEntity } from '../agent-core/entities/agent-model.entity';

import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentModelProviderEntity as ProviderEntity } from '../agent-core/entities/agent-model-provider.entity';
import { AgentModelEntity as ModelEntity } from '../agent-core/entities/agent-model.entity';
import { decryptSecret, isEncryptedValue } from '../config/config-crypto.util';

/** 知识库向量维度，必须与 `kb_chunk.embedding vector(1024)` 一致 */
export const KNOWLEDGE_EMBEDDING_DIM = 1024;

/** 失败重试的基准退避时长，按 2 的幂次放大 */
const RETRY_BASE_MS = 200;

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
 * 等一会儿再重试。
 *
 * @param ms 毫秒
 */
function sleep(ms: number) {
  return new Promise((done) => {
    setTimeout(done, ms);
  });
}

interface EmbeddingResponse {
  data?: Array<{ embedding?: unknown; index?: number }>;
  error?: { message?: string };
}

/**
 * 知识库 embedding。
 *
 * 复用模型配置里 `capabilities.embedding=true` 的启用模型和供应商密钥，
 * 走 OpenAI 兼容的 `/embeddings` 接口。返回维度不是 1024 直接失败，
 * 不允许把不同维度的向量写进同一个知识库。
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
    @InjectRepository(ModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(ProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
    private readonly config: ConfigService,
  ) {}

  /**
   * 单批向量生成。
   *
   * @param texts 切片正文
   */
  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const { apiKey, model, provider } = await this.resolveConfig();
    const url = `${provider.baseUrl.replace(/\/+$/, '')}/embeddings`;
    const timeoutMs = Math.max(
      1000,
      Number(this.config.get('AGENT_KNOWLEDGE_EMBED_TIMEOUT_MS', 20_000)),
    );

    let lastError = '';
    for (let attempt = 0; attempt <= provider.maxRetries; attempt += 1) {
      try {
        const response = await fetch(url, {
          body: JSON.stringify({
            encoding_format: 'float',
            input: texts,
            model: model.modelId,
          }),
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          method: 'POST',
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          const body = await response.text();
          lastError = `HTTP ${response.status}: ${body.slice(0, 160)}`;
          // 429 是并发打满时最常见的返回，跟 5xx 一样值得退避重试；
          // 其余 4xx（鉴权、模型不存在）重试也不会变好。
          if (response.status !== 429 && response.status < 500) break;
          await sleep(RETRY_BASE_MS * 2 ** attempt);
          continue;
        }
        const body = (await response.json()) as EmbeddingResponse;
        return this.normalize(body, texts.length);
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        await sleep(RETRY_BASE_MS * 2 ** attempt);
      }
    }
    this.logger.warn(`向量模型调用失败：${lastError.slice(0, 240)}`);
    throw new ServiceUnavailableException('向量模型调用失败，请稍后重试');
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
   * @param body 响应体
   * @param expected 期望条数
   */
  private normalize(body: EmbeddingResponse, expected: number): number[][] {
    const items = Array.isArray(body.data) ? [...body.data] : [];
    if (items.length !== expected) {
      throw new ServiceUnavailableException(
        `向量模型返回条数异常：期望 ${expected}，实际 ${items.length}`,
      );
    }
    items.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    return items.map((item, index) => {
      const vector = item.embedding;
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

  /**
   * 密文优先，其次环境变量；不在日志里输出密钥。
   *
   * @param provider 供应商
   */
  private resolveApiKey(provider: AgentModelProviderEntity): string {
    const cipher = provider.apiKeyCipher;
    if (cipher && isEncryptedValue(cipher)) {
      try {
        return decryptSecret(cipher);
      } catch {
        this.logger.warn(
          `供应商 ${provider.code} 的密钥解密失败，改用环境变量`,
        );
      }
    }
    const fromEnv = String(this.config.get('AGENT_MODEL_API_KEY', '')).trim();
    return fromEnv || 'not-configured';
  }

  /**
   * 读取启用的向量模型与供应商密钥。
   */
  private async resolveConfig() {
    const model = await this.models
      .createQueryBuilder('model')
      .where("model.capabilities ->> 'embedding' = 'true'")
      .andWhere('model.status = 1')
      .orderBy('model.created_at', 'ASC')
      .getOne();
    if (!model) {
      throw new ServiceUnavailableException(
        '未配置启用的向量模型，请先在模型配置里新增向量模型',
      );
    }
    const provider = await this.providers
      .createQueryBuilder('provider')
      .addSelect('provider.apiKeyCipher')
      .where('provider.id = :id', { id: model.providerId })
      .getOne();
    if (!provider || !provider.enabled) {
      throw new ServiceUnavailableException(
        `向量模型 ${model.key} 的供应商未启用`,
      );
    }
    return {
      apiKey: this.resolveApiKey(provider),
      model,
      provider,
    };
  }
}
