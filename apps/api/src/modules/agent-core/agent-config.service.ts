import type {
  AgentModel,
  AgentModelProvider,
  AgentToolItem,
} from '@vben/contracts';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentModelProviderEntity } from './entities/agent-model-provider.entity';
import { AgentModelEntity } from './entities/agent-model.entity';
import { AgentToolEntity } from './entities/agent-tool.entity';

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
  ) {}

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
        'contextWindow' | 'maxOutput' | 'priceIn' | 'priceOut' | 'status'
      >
    >,
  ): Promise<void> {
    await this.models.update(id, patch);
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
