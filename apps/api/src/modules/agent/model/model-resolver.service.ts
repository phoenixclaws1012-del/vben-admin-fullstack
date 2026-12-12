import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  decryptSecret,
  isEncryptedValue,
} from '../../config/config-crypto.util';
import { AgentModelProviderEntity } from '../entities/agent-model-provider.entity';
import { AgentModelEntity } from '../entities/agent-model.entity';

/** 解析出的模型调用端点：调用方只需要地址、密钥与模型标识，不接触实体 */
export interface ResolvedModelEndpoint {
  /** 解密后的密钥，未配置时回落占位值 */
  apiKey: string;
  /** 兼容 OpenAI 协议的供应商根地址 */
  baseUrl: string;
  /** 最大重试次数 */
  maxRetries: number;
  /** 供应商原始模型名 */
  modelId: string;
  /** 模型 key */
  modelKey: string;
  /** 供应商编码 */
  providerCode: string;
}

/**
 * 模型配置解析。
 *
 * 把「查启用模型 + 查供应商 + 解密钥」收敛到 agent 域，供知识库等外部
 * 横切/业务模块复用；使用方只拿到端点字段，不直接依赖模型与供应商实体。
 */
@Injectable()
export class AgentModelResolverService {
  private readonly logger = new Logger(AgentModelResolverService.name);

  constructor(
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentModelProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
    private readonly config: ConfigService,
  ) {}

  /**
   * 解析启用的对话模型端点；无法解析时返回 `null`，由调用方按「不扩展」降级。
   *
   * @param preferKey 指定模型 key；缺省时读取 `AGENT_KNOWLEDGE_EXPAND_MODEL`
   */
  async resolveChatEndpoint(
    preferKey?: string,
  ): Promise<null | ResolvedModelEndpoint> {
    const preferred = (
      preferKey ?? String(this.config.get('AGENT_KNOWLEDGE_EXPAND_MODEL', ''))
    ).trim();
    // 模型配置里没有单独的 chat 能力位，对话模型就是「非向量模型」；
    // 优先支持工具调用的，那是系统里实际跑对话的那一类。
    const builder = this.models
      .createQueryBuilder('model')
      .where("COALESCE(model.capabilities ->> 'embedding', 'false') <> 'true'")
      .andWhere('model.status = 1');
    if (preferred) {
      builder.andWhere('model.key = :key', { key: preferred });
    }
    const model = await builder
      .orderBy("COALESCE(model.capabilities ->> 'toolCall', 'false')", 'DESC')
      .addOrderBy('model.created_at', 'ASC')
      .getOne();
    if (!model) return null;
    const provider = await this.providers
      .createQueryBuilder('provider')
      .addSelect('provider.apiKeyCipher')
      .where('provider.id = :id', { id: model.providerId })
      .getOne();
    if (!provider || !provider.enabled) return null;

    return {
      apiKey: this.resolveChatApiKey(provider),
      baseUrl: provider.baseUrl,
      maxRetries: provider.maxRetries,
      modelId: model.modelId,
      modelKey: model.key,
      providerCode: provider.code,
    };
  }

  /**
   * 解析启用的向量模型端点。
   *
   * 无模型或供应商未启用时抛 `ServiceUnavailableException`；密钥密文优先，
   * 解密失败回落环境变量，日志不输出密钥。
   */
  async resolveEmbeddingEndpoint(): Promise<ResolvedModelEndpoint> {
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
      apiKey: this.resolveEmbeddingApiKey(provider),
      baseUrl: provider.baseUrl,
      maxRetries: provider.maxRetries,
      modelId: model.modelId,
      modelKey: model.key,
      providerCode: provider.code,
    };
  }

  /**
   * 对话模型密钥：环境变量兜底，密文优先覆盖；解密失败记调试日志并回落环境变量。
   */
  private resolveChatApiKey(provider: AgentModelProviderEntity): string {
    const cipher = provider.apiKeyCipher;
    let apiKey = String(this.config.get('AGENT_MODEL_API_KEY', '')).trim();
    if (cipher && isEncryptedValue(cipher)) {
      try {
        apiKey = decryptSecret(cipher);
      } catch {
        this.logger.debug(`供应商 ${provider.code} 密钥解密失败，改用环境变量`);
      }
    }
    return apiKey || 'not-configured';
  }

  /**
   * 向量模型密钥：密文优先，解密失败告警并回落环境变量；不在日志输出密钥。
   */
  private resolveEmbeddingApiKey(provider: AgentModelProviderEntity): string {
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
}
