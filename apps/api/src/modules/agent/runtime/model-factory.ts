import type { LanguageModel } from 'ai';

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  decryptSecret,
  isEncryptedValue,
} from '../../config/config-crypto.util';
import { AgentModelProviderEntity } from '../entities/agent-model-provider.entity';
import { AgentModelEntity } from '../entities/agent-model.entity';

/** ai 包接受的 v4 模型结构 */
type ChatModel = Extract<LanguageModel, { specificationVersion: 'v4' }>;

/** 解析结果 */
export interface ResolvedModel {
  /** 可直接传给 streamText 的模型 */
  model: ChatModel;
  /** 模型配置，用于成本折算 */
  info: AgentModelEntity;
  /** 是否启用了 fallback 代理 */
  hasFallback: boolean;
}

/**
 * 模型工厂。
 *
 * 按 `sys_agent_model.key` 组装模型：密钥优先取库内密文，
 * 没配则回落到环境变量 `AGENT_MODEL_API_KEY`；主模型失败时切 fallback，
 * 并在 trace 里标记实际使用的模型与降级原因。
 */
@Injectable()
export class AgentModelFactory {
  private readonly logger = new Logger(AgentModelFactory.name);

  constructor(
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentModelProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
    private readonly config: ConfigService,
  ) {}

  /**
   * 按 key 取模型配置。
   *
   * @param key 模型 key
   */
  async getInfo(key: string): Promise<AgentModelEntity> {
    const found = await this.models.findOne({ where: { key, status: 1 } });
    if (!found) throw new Error(`模型 ${key} 未配置或已停用`);
    return found;
  }

  /**
   * 组装模型；传了 `fallbackKey` 时返回带降级能力的代理。
   *
   * @param key 主模型 key
   * @param fallbackKey 兜底模型 key
   * @param onDegrade 降级回调，用于打点
   */
  async resolve(
    key: string,
    fallbackKey?: null | string,
    onDegrade?: (reason: string) => void,
  ): Promise<ResolvedModel> {
    const info = await this.getInfo(key);
    const primary = await this.createModel(info);
    if (!fallbackKey || fallbackKey === key) {
      return { hasFallback: false, info, model: primary };
    }
    const fallbackInfo = await this.models.findOne({
      where: { key: fallbackKey, status: 1 },
    });
    if (!fallbackInfo) {
      return { hasFallback: false, info, model: primary };
    }
    const fallback = await this.createModel(fallbackInfo);
    return {
      hasFallback: true,
      info,
      model: this.withFallback(primary, fallback, (reason) => {
        this.logger.warn(`模型 ${key} 降级到 ${fallbackKey}：${reason}`);
        onDegrade?.(reason);
      }),
    };
  }

  /**
   * 造一个 chat 模型。
   *
   * @param info 模型配置
   */
  private async createModel(info: AgentModelEntity): Promise<ChatModel> {
    const provider = await this.providers
      .createQueryBuilder('p')
      .addSelect('p.apiKeyCipher')
      .where('p.id = :id', { id: info.providerId })
      .getOne();
    if (!provider || !provider.enabled) {
      throw new Error(`模型 ${info.key} 的供应商未启用`);
    }
    const apiKey = this.resolveApiKey(provider);
    const client = createOpenAICompatible({
      apiKey,
      baseURL: provider.baseUrl,
      name: provider.code,
    });
    return client.chatModel(info.modelId);
  }

  /**
   * 解析密钥：库内密文优先，其次环境变量。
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
    if (fromEnv) return fromEnv;
    // 没密钥也放行到请求阶段：本地可用 stub / 网关免鉴权，失败时按 UNAVAILABLE 降级
    return 'not-configured';
  }

  /**
   * 包一层 fallback：只在请求阶段失败（超时、连接错误、5xx）时切换，
   * 已经吐出增量文本后不重试，避免半截答案拼接。
   *
   * @param primary 主模型
   * @param fallback 兜底模型
   * @param onDegrade 降级回调
   */
  private withFallback(
    primary: ChatModel,
    fallback: ChatModel,
    onDegrade: (reason: string) => void,
  ): ChatModel {
    // 不能用对象展开：`provider`、`supportedUrls` 是原型上的 getter，
    // 展开后会丢，AI SDK 读 provider 时直接报 undefined.split。
    return new Proxy(primary, {
      get(target, property) {
        if (property === 'doGenerate') {
          return async (options: Parameters<ChatModel['doGenerate']>[0]) => {
            try {
              return await target.doGenerate(options);
            } catch (error) {
              if (!isRetryable(error)) throw error;
              onDegrade(describeError(error));
              return fallback.doGenerate(options);
            }
          };
        }
        if (property === 'doStream') {
          return async (options: Parameters<ChatModel['doStream']>[0]) => {
            try {
              return await target.doStream(options);
            } catch (error) {
              if (!isRetryable(error)) throw error;
              onDegrade(describeError(error));
              return fallback.doStream(options);
            }
          };
        }
        return Reflect.get(target, property);
      },
    });
  }
}

/** 是否值得切 fallback：超时、网络错误、429 与 5xx */
export function isRetryable(error: unknown): boolean {
  const typed = error as {
    name?: string;
    statusCode?: number;
    status?: number;
  };
  if (!typed) return false;
  if (typed.name === 'AbortError' || typed.name === 'TimeoutError') return true;
  if (typed.name === 'TypeError') return true;
  const status = typed.statusCode ?? typed.status;
  if (typeof status === 'number') {
    return status === 408 || status === 429 || status >= 500;
  }
  return false;
}

/** 错误摘要，只进日志与 trace，不进用户界面 */
export function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}
