import type {
  AgentModel,
  AgentModelProvider,
  AgentModelReference,
  AgentStatus,
  AgentToolItem,
} from '@vben/contracts';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { encryptSecret } from '../config/config-crypto.util';
import { AgentDefinitionEntity } from './entities/agent-definition.entity';
import { AgentModelProviderEntity } from './entities/agent-model-provider.entity';
import { AgentModelEntity } from './entities/agent-model.entity';
import { AgentToolEntity } from './entities/agent-tool.entity';

/** 模型名转内部 key：`zai-org/GLM-5.3-Flash` → `zai-org-glm-5.3-flash` */
function toModelKey(modelId: string): string {
  return modelId
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9._-]+/g, '-')
    .replaceAll(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, 64);
}

/** 只保留 OpenAI 兼容根地址，避免用户把 `/chat/completions` 也填进来 */
function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/+$/, '');
}

/**
 * 配置目录服务：工具、模型、供应商的只读列表与少量可编辑字段。
 *
 * 敏感字段（api_key_cipher）永远不出库，列表只回掩码。
 */
@Injectable()
export class AgentConfigService {
  constructor(
    @InjectRepository(AgentToolEntity)
    private readonly tools: Repository<AgentToolEntity>,
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentModelProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
    @InjectRepository(AgentDefinitionEntity)
    private readonly definitions: Repository<AgentDefinitionEntity>,
  ) {}

  /**
   * 新增模型。
   *
   * @param input 模型配置
   */
  async createModel(input: {
    capabilities?: Record<string, boolean>;
    contextWindow?: number;
    key?: string;
    maxOutput?: number;
    modelId: string;
    priceCachedIn?: number;
    priceIn?: number;
    priceOut?: number;
    providerId: string;
    status?: number;
  }): Promise<string> {
    const baseKey =
      input.key?.trim().toLowerCase() || toModelKey(input.modelId);
    const normalizedKey = baseKey || 'model';
    let key = normalizedKey;
    let suffix = 2;
    while (await this.models.findOne({ where: { key } })) {
      key = `${normalizedKey.slice(0, 60)}-${suffix}`;
      suffix += 1;
    }
    const provider = await this.providers.findOne({
      where: { id: input.providerId },
    });
    if (!provider) throw new BadRequestException('供应商不存在');
    const saved = await this.models.save(
      this.models.create({
        capabilities: input.capabilities ?? {},
        contextWindow: input.contextWindow ?? 32_768,
        key,
        maxOutput: input.maxOutput ?? 2048,
        modelId: input.modelId.trim(),
        priceCachedIn: input.priceCachedIn ?? 0,
        priceIn: input.priceIn ?? 0,
        priceOut: input.priceOut ?? 0,
        providerId: input.providerId,
        status: input.status ?? 1,
      }),
    );
    return saved.id;
  }

  /**
   * 新增供应商。
   *
   * @param input 供应商配置，apiKey 明文现加密
   */
  async createProvider(input: {
    apiKey?: string;
    baseUrl: string;
    code: string;
    enabled?: boolean;
    maxRetries?: number;
    name: string;
    timeoutMs?: number;
  }): Promise<string> {
    const code = input.code.trim().toLowerCase();
    const exists = await this.providers.findOne({ where: { code } });
    if (exists) throw new ConflictException(`供应商 ${code} 已存在`);
    const saved = await this.providers.save(
      this.providers.create({
        apiKeyCipher: input.apiKey?.trim()
          ? encryptSecret(input.apiKey.trim())
          : null,
        baseUrl: normalizeBaseUrl(input.baseUrl),
        code,
        enabled: input.enabled ?? true,
        maxRetries: input.maxRetries ?? 1,
        name: input.name.trim(),
        timeoutMs: input.timeoutMs ?? 20_000,
      }),
    );
    return saved.id;
  }

  /**
   * 物理删除模型。
   *
   * 被任意 Agent 版本（草稿或已发布）的主模型或兜底模型引用时拒绝删除；
   * 供应商不随模型删除。
   *
   * @param id 模型主键
   */
  async deleteModel(id: string): Promise<string> {
    const model = await this.models.findOne({ where: { id } });
    if (!model) throw new NotFoundException('模型不存在');

    const references = await this.listModelReferences(model.key);
    if (references.length > 0) {
      const labels = references
        .map(
          (ref) =>
            `${ref.key} v${ref.version}（${ref.status === 'published' ? '已发布' : '草稿'}）`,
        )
        .join('、');
      throw new UnprocessableEntityException({
        message: `该模型被以下 Agent 版本引用：${labels}，请先解除引用或删除对应版本后再删除`,
        details: { agents: references },
      });
    }

    await this.models.delete(id);
    return id;
  }

  /**
   * 引用某模型的定义逐版本明细，按 key、version 升序。
   *
   * 引用明细接口与删除拦截共用本方法，避免两套查询逻辑漂移。
   *
   * @param modelKey 模型 key
   */
  async listModelReferences(modelKey: string): Promise<AgentModelReference[]> {
    const rows = await this.definitions
      .createQueryBuilder('d')
      .where('d.model = :key OR d.fallbackModel = :key', {
        key: modelKey,
      })
      .orderBy('d.key', 'ASC')
      .addOrderBy('d.version', 'ASC')
      .getMany();
    return rows.map((row) => ({
      fallbackModel: row.fallbackModel,
      id: row.id,
      key: row.key,
      model: row.model,
      name: row.name,
      status: row.status as AgentStatus,
      version: row.version,
    }));
  }

  /** 模型列表 */
  async listModels(): Promise<AgentModel[]> {
    const rows = await this.models.find({ order: { key: 'ASC' } });
    const providers = await this.providers.find();
    const codeById = new Map(providers.map((item) => [item.id, item.code]));
    return rows.map((row) => ({
      capabilities: row.capabilities ?? {},
      contextWindow: row.contextWindow,
      id: row.id,
      key: row.key,
      maxOutput: row.maxOutput,
      modelId: row.modelId,
      priceCachedIn: Number(row.priceCachedIn ?? 0),
      priceIn: Number(row.priceIn ?? 0),
      priceOut: Number(row.priceOut ?? 0),
      providerCode: codeById.get(row.providerId) ?? '',
      providerId: row.providerId,
      status: row.status,
    }));
  }

  /** 供应商列表，密钥只回掩码 */
  async listProviders(): Promise<AgentModelProvider[]> {
    const rows = await this.providers
      .createQueryBuilder('p')
      .addSelect('p.apiKeyCipher')
      .orderBy('p.code', 'ASC')
      .getMany();
    return rows.map((row) => ({
      apiKeyMask: row.apiKeyCipher ? '****已配置' : '',
      baseUrl: row.baseUrl,
      code: row.code,
      enabled: row.enabled,
      id: row.id,
      maxRetries: row.maxRetries,
      name: row.name,
      timeoutMs: row.timeoutMs,
    }));
  }

  /**
   * 模型被引用的逐版本明细；模型不存在抛 404，无引用返回空数组。
   *
   * @param id 模型主键
   */
  async listReferences(id: string): Promise<AgentModelReference[]> {
    const model = await this.models.findOne({ where: { id } });
    if (!model) throw new NotFoundException('模型不存在');
    return this.listModelReferences(model.key);
  }

  /** 工具列表 */
  async listTools(): Promise<AgentToolItem[]> {
    const rows = await this.tools.find({ order: { key: 'ASC' } });
    return rows.map((row) => ({
      description: row.description,
      enabled: row.enabled,
      id: row.id,
      inputSchema: row.inputSchema,
      key: row.key,
      kind: row.kind,
      name: row.name,
      outputSchema: row.outputSchema,
      permissionCode: row.permissionCode,
    }));
  }

  /**
   * 更新模型的可编辑字段。
   *
   * @param id 主键
   * @param patch 补丁
   */
  async updateModel(
    id: string,
    patch: Partial<
      Pick<
        AgentModelEntity,
        | 'capabilities'
        | 'contextWindow'
        | 'maxOutput'
        | 'modelId'
        | 'priceCachedIn'
        | 'priceIn'
        | 'priceOut'
        | 'providerId'
        | 'status'
      >
    >,
  ): Promise<void> {
    if (patch.providerId) {
      const provider = await this.providers.findOne({
        where: { id: patch.providerId },
      });
      if (!provider) throw new BadRequestException('供应商不存在');
    }
    const result = await this.models.update(id, patch);
    if (!result.affected) throw new NotFoundException('模型不存在');
  }

  /**
   * 更新供应商。
   *
   * @param id 主键
   * @param patch 补丁，apiKey 留空不修改
   */
  async updateProvider(
    id: string,
    patch: {
      apiKey?: string;
      baseUrl?: string;
      enabled?: boolean;
      maxRetries?: number;
      name?: string;
      timeoutMs?: number;
    },
  ): Promise<void> {
    const update: Partial<AgentModelProviderEntity> = {};
    if (patch.name !== undefined) update.name = patch.name.trim();
    if (patch.baseUrl !== undefined) {
      update.baseUrl = normalizeBaseUrl(patch.baseUrl);
    }
    if (patch.enabled !== undefined) update.enabled = patch.enabled;
    if (patch.maxRetries !== undefined) update.maxRetries = patch.maxRetries;
    if (patch.timeoutMs !== undefined) update.timeoutMs = patch.timeoutMs;
    if (patch.apiKey?.trim()) {
      update.apiKeyCipher = encryptSecret(patch.apiKey.trim());
    }
    if (Object.keys(update).length === 0) return;
    const result = await this.providers.update(id, update);
    if (!result.affected) throw new NotFoundException('供应商不存在');
  }

  /**
   * 更新工具的可编辑字段。
   *
   * @param id 主键
   * @param patch 补丁
   */
  async updateTool(
    id: string,
    patch: { description?: string; enabled?: boolean },
  ): Promise<void> {
    await this.tools.update(id, patch);
  }
}
