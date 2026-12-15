import type { BaseChatModel } from '@langchain/core/language_models/chat_models';

import { ChatOpenAI } from '@langchain/openai';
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

/** 解析结果 */
export interface ResolvedModel {
  /** 主模型，可直接 bindTools / stream */
  model: BaseChatModel;
  /** 兜底模型，未配置降级时为 undefined */
  fallback?: BaseChatModel;
  /** 模型配置，用于成本折算 */
  info: AgentModelEntity;
  /** 是否启用了 fallback 代理 */
  hasFallback: boolean;
}

/**
 * 模型工厂。
 *
 * 按 `sys_agent_model.key` 组装 LangChain `ChatOpenAI`：
 * 密钥优先取库内密文，没配则回落到环境变量 `AGENT_MODEL_API_KEY`；
 * 主模型失败时由调用方切 `fallback`，并在 trace 里标记降级原因。
 *
 * 走 OpenAI 兼容协议，所以任何兼容网关 / vLLM / 自建服务都能直接接。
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
   * 组装模型；传了 `fallbackKey` 时同时返回兜底模型。
   *
   * 降级不在这里做：运行时需要知道「这一步是否已经吐出增量文本」，
   * 只有还没出字才允许切兜底，避免半截答案拼接。
   *
   * @param key 主模型 key
   * @param fallbackKey 兜底模型 key
   * @param options 单次任务覆盖项（改写、路由这类要求 temperature=0 的调用）
   */
  async resolve(
    key: string,
    fallbackKey?: null | string,
    options?: { temperature?: number },
  ): Promise<ResolvedModel> {
    const info = await this.getInfo(key);
    const model = await this.createModel(info, options);
    if (!fallbackKey || fallbackKey === key) {
      return { hasFallback: false, info, model };
    }
    const fallbackInfo = await this.models.findOne({
      where: { key: fallbackKey, status: 1 },
    });
    if (!fallbackInfo) {
      return { hasFallback: false, info, model };
    }
    const fallback = await this.createModel(fallbackInfo, options);
    return { fallback, hasFallback: true, info, model };
  }

  /**
   * 造一个 LangChain chat 模型。
   *
   * @param info 模型配置
   * @param options 单次任务覆盖项
   */
  private async createModel(
    info: AgentModelEntity,
    options?: { temperature?: number },
  ): Promise<BaseChatModel> {
    const provider = await this.providers
      .createQueryBuilder('p')
      .addSelect('p.apiKeyCipher')
      .where('p.id = :id', { id: info.providerId })
      .getOne();
    if (!provider || !provider.enabled) {
      throw new Error(`模型 ${info.key} 的供应商未启用`);
    }
    const apiKey = this.resolveApiKey(provider);
    return new ChatOpenAI({
      apiKey,
      configuration: {
        baseURL: provider.baseUrl,
      },
      maxRetries: 1,
      maxTokens: info.maxOutput > 0 ? info.maxOutput : undefined,
      model: info.modelId,
      temperature: options?.temperature,
    });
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
}

/** 是否值得切 fallback：超时、网络错误、429 与 5xx */
export function isRetryable(error: unknown): boolean {
  const typed = error as {
    code?: string;
    name?: string;
    response?: { status?: number };
    status?: number;
    statusCode?: number;
  };
  if (!typed) return false;
  const name = typed.name ?? '';
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  if (name === 'APIConnectionError' || name === 'APIConnectionTimeoutError') {
    return true;
  }
  if (name === 'TypeError') return true;
  const status =
    typed.statusCode ?? typed.status ?? typed.response?.status ?? undefined;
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
