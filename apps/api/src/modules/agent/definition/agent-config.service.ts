import type {
  AgentModel,
  AgentModelProvider,
  AgentModelReference,
  AgentStatus,
  AgentToolItem,
  AgentToolRevision,
  AgentToolRisk,
} from '@vben/contracts';

import type { AuditContext } from '../../audit/audit-context';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../../audit/audit-context';
import { AgentAuditService } from '../../audit/audit.service';
import { encryptSecret } from '../../config/config-crypto.util';
import { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import { AgentModelProviderEntity } from '../entities/agent-model-provider.entity';
import { AgentModelEntity } from '../entities/agent-model.entity';
import { AgentToolRevisionEntity } from '../entities/agent-tool-revision.entity';
import { AgentToolEntity } from '../entities/agent-tool.entity';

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
    @InjectRepository(AgentToolRevisionEntity)
    private readonly toolRevisions: Repository<AgentToolRevisionEntity>,
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentModelProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
    @InjectRepository(AgentDefinitionEntity)
    private readonly definitions: Repository<AgentDefinitionEntity>,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 新增模型。
   *
   * @param input 模型配置
   */
  async createModel(
    input: {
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
    },
    auditContext?: AuditContext,
  ): Promise<string> {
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
    await this.audit?.record({
      action: AUDIT_ACTION.ModelCreate,
      after: modelSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Model,
    });
    return saved.id;
  }

  /**
   * 新增供应商。
   *
   * @param input 供应商配置，apiKey 明文现加密
   */
  async createProvider(
    input: {
      apiKey?: string;
      baseUrl: string;
      code: string;
      enabled?: boolean;
      maxRetries?: number;
      name: string;
      timeoutMs?: number;
    },
    auditContext?: AuditContext,
  ): Promise<string> {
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
    await this.audit?.record({
      action: AUDIT_ACTION.ProviderCreate,
      after: providerSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.code,
      resourceType: AUDIT_RESOURCE.Provider,
    });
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
  async deleteModel(id: string, auditContext?: AuditContext): Promise<string> {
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
    await this.audit?.record({
      action: AUDIT_ACTION.ModelDelete,
      before: modelSnapshot(model),
      after: {},
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: model.id,
      resourceKey: model.key,
      resourceType: AUDIT_RESOURCE.Model,
    });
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

  /**
   * 工具配置的历史版本，按版本倒序。
   *
   * @param id 工具主键
   */
  async listToolRevisions(id: string): Promise<AgentToolRevision[]> {
    const tool = await this.tools.findOne({ where: { id } });
    if (!tool) throw new NotFoundException('工具不存在');
    const rows = await this.toolRevisions.find({
      order: { version: 'DESC' },
      where: { toolId: id },
    });
    return rows.map((row) => ({
      action: row.action,
      changeNote: row.changeNote,
      createdAt: row.createdAt.toISOString(),
      id: row.id,
      operatorName: row.operatorName,
      sourceVersion: row.sourceVersion,
      version: row.version,
    }));
  }

  /** 工具列表 */
  async listTools(): Promise<AgentToolItem[]> {
    const rows = await this.tools.find({ order: { key: 'ASC' } });
    const [references, revisionCounts] = await Promise.all([
      this.countToolReferences(),
      this.countToolRevisions(),
    ]);
    return rows.map((row) => ({
      deprecated: row.deprecated ?? false,
      description: row.description,
      enabled: row.enabled,
      id: row.id,
      inputSchema: row.inputSchema,
      key: row.key,
      kind: row.kind,
      name: row.name,
      outputSchema: row.outputSchema,
      owner: row.owner ?? null,
      permissionCode: row.permissionCode,
      publishedReferenceCount: references.get(row.key)?.published ?? 0,
      referenceCount: references.get(row.key)?.total ?? 0,
      revisionCount: revisionCounts.get(row.id) ?? 0,
      riskLevel: row.riskLevel ?? 'low',
      updatedAt: row.updatedAt?.toISOString() ?? new Date(0).toISOString(),
      updatedByName: row.updatedByName ?? null,
      version: row.version ?? 1,
    }));
  }

  /**
   * 回滚到指定配置版本。
   *
   * 回滚会生成一个新版本，而不是改写历史；如果目标快照是停用状态且仍被
   * 已发布 Agent 引用，必须显式 `force` 才能落库。
   *
   * @param id 工具主键
   * @param version 目标版本
   * @param auditContext 审计上下文
   * @param force 是否确认停用影响
   * @param changeNote 回滚说明
   */
  async rollbackTool(
    id: string,
    version: number,
    auditContext?: AuditContext,
    force = false,
    changeNote?: string,
  ): Promise<void> {
    const existing = await this.tools.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('工具不存在');
    const revision = await this.toolRevisions.findOne({
      where: { toolId: id, version },
    });
    if (!revision) throw new NotFoundException('工具版本不存在');

    const snapshot = revision.snapshot ?? {};
    const nextEnabled = Boolean(snapshot.enabled);
    if (existing.enabled && !nextEnabled) {
      const published = await this.countPublishedReferences(existing.key);
      if (published > 0 && !force) {
        throw new ConflictException(
          `回滚后该工具将停用，但仍有 ${published} 个已发布 Agent 引用；确认回滚请传入 force=true`,
        );
      }
    }

    const before = toolConfigSnapshot(existing);
    Object.assign(existing, {
      deprecated: Boolean(snapshot.deprecated),
      description: snapshotString(snapshot.description),
      enabled: nextEnabled,
      owner: snapshotNullableString(snapshot.owner),
      riskLevel: normalizeRisk(snapshot.riskLevel),
      updatedBy: auditContext?.actorId ?? null,
      updatedByName: auditContext?.actorName ?? null,
      version: (existing.version ?? 1) + 1,
    });
    await this.tools.save(existing);
    await this.toolRevisions.save(
      this.toolRevisions.create({
        action: 'rollback',
        changeNote: changeNote?.trim() || `回滚到版本 v${version}`,
        operatorId: auditContext?.actorId ?? null,
        operatorName: auditContext?.actorName ?? null,
        snapshot: toolConfigSnapshot(existing),
        sourceVersion: version,
        toolId: id,
        version: existing.version,
      }),
    );
    await this.audit?.record({
      action: AUDIT_ACTION.ToolRollback,
      after: toolConfigSnapshot(existing),
      before,
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: existing.id,
      resourceKey: existing.key,
      resourceType: AUDIT_RESOURCE.Tool,
    });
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
    auditContext?: AuditContext,
  ): Promise<void> {
    const existing = await this.models.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('模型不存在');
    if (patch.providerId) {
      const provider = await this.providers.findOne({
        where: { id: patch.providerId },
      });
      if (!provider) throw new BadRequestException('供应商不存在');
    }
    const result = await this.models.update(id, patch);
    if (!result.affected) throw new NotFoundException('模型不存在');
    await this.audit?.record({
      action: AUDIT_ACTION.ModelUpdate,
      before: modelSnapshot(existing),
      after: modelSnapshot({ ...existing, ...patch }),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: existing.id,
      resourceKey: existing.key,
      resourceType: AUDIT_RESOURCE.Model,
    });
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
    auditContext?: AuditContext,
  ): Promise<void> {
    const existing = await this.providers.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('供应商不存在');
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
    await this.audit?.record({
      action: AUDIT_ACTION.ProviderUpdate,
      before: providerSnapshot(existing),
      after: providerSnapshot({ ...existing, ...update }),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: existing.id,
      resourceKey: existing.code,
      resourceType: AUDIT_RESOURCE.Provider,
    });
  }

  /**
   * 更新工具的可编辑字段，并追加一条不可变版本快照。
   *
   * @param id 主键
   * @param patch 补丁
   */
  async updateTool(
    id: string,
    patch: {
      changeNote?: string;
      deprecated?: boolean;
      description?: string;
      enabled?: boolean;
      owner?: null | string;
      riskLevel?: AgentToolRisk;
    },
    auditContext?: AuditContext,
    force = false,
  ): Promise<void> {
    const existing = await this.tools.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('工具不存在');
    if (existing.enabled && patch.enabled === false) {
      // 停用会直接影响线上 Agent：先算出已发布引用数，要求显式确认再落库
      const published = await this.countPublishedReferences(existing.key);
      if (published > 0 && !force) {
        throw new ConflictException(
          `该工具仍被 ${published} 个已发布 Agent 引用，停用会导致这些 Agent 运行失败；确认停用请传入 force=true`,
        );
      }
    }
    const before = toolConfigSnapshot(existing);
    const changed =
      (patch.description !== undefined &&
        patch.description.trim() !== existing.description) ||
      (patch.enabled !== undefined && patch.enabled !== existing.enabled) ||
      (patch.owner !== undefined &&
        (patch.owner?.trim() || null) !== (existing.owner ?? null)) ||
      (patch.riskLevel !== undefined &&
        normalizeRisk(patch.riskLevel) !== (existing.riskLevel ?? 'low')) ||
      (patch.deprecated !== undefined &&
        patch.deprecated !== (existing.deprecated ?? false));
    // 只改说明文字以外没有实际变化时不制造空版本
    if (!changed) return;
    const next = {
      ...existing,
      ...(patch.description === undefined
        ? {}
        : { description: patch.description.trim() }),
      ...(patch.enabled === undefined ? {} : { enabled: patch.enabled }),
      ...(patch.owner === undefined
        ? {}
        : { owner: patch.owner?.trim() || null }),
      ...(patch.riskLevel === undefined
        ? {}
        : { riskLevel: normalizeRisk(patch.riskLevel) }),
      ...(patch.deprecated === undefined
        ? {}
        : { deprecated: patch.deprecated }),
      updatedBy: auditContext?.actorId ?? null,
      updatedByName: auditContext?.actorName ?? null,
      version: (existing.version ?? 1) + 1,
    };
    Object.assign(existing, next);
    await this.tools.save(existing);
    await this.toolRevisions.save(
      this.toolRevisions.create({
        action: 'update',
        changeNote: patch.changeNote?.trim() || '更新工具配置',
        operatorId: auditContext?.actorId ?? null,
        operatorName: auditContext?.actorName ?? null,
        snapshot: toolConfigSnapshot(existing),
        toolId: id,
        version: existing.version,
      }),
    );
    await this.audit?.record({
      action: AUDIT_ACTION.ToolUpdate,
      after: toolConfigSnapshot(existing),
      before,
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: existing.id,
      resourceKey: existing.key,
      resourceType: AUDIT_RESOURCE.Tool,
    });
  }

  /** 统计某工具被已发布 Agent 引用的数量 */
  private async countPublishedReferences(toolKey: string): Promise<number> {
    return this.definitions
      .createQueryBuilder('definition')
      .where('definition.tool_keys @> CAST(:json AS jsonb)', {
        json: JSON.stringify([toolKey]),
      })
      .andWhere('definition.status = :status', { status: 'published' })
      .getCount();
  }

  /**
   * 统计每个工具被多少 Agent 定义引用。
   *
   * 工具列表不大，一次读出定义的 tool_keys 在内存里聚合，避免每个工具
   * 单独查一次 JSONB；同一版本重复写同一个 key 只算一次。
   */
  private async countToolReferences(): Promise<
    Map<string, { published: number; total: number }>
  > {
    const definitions = await this.definitions.find({
      select: { status: true, toolKeys: true },
    });
    const counts = new Map<string, { published: number; total: number }>();
    for (const definition of definitions) {
      const toolKeys = definition.toolKeys;
      if (!toolKeys) continue;
      for (const key of new Set(toolKeys)) {
        const current = counts.get(key) ?? { published: 0, total: 0 };
        current.total += 1;
        if (definition.status === 'published') current.published += 1;
        counts.set(key, current);
      }
    }
    return counts;
  }

  /** 每个工具的历史版本数 */
  private async countToolRevisions(): Promise<Map<string, number>> {
    const rows = await this.toolRevisions
      .createQueryBuilder('revision')
      .select('revision.tool_id', 'toolId')
      .addSelect('COUNT(*)', 'count')
      .groupBy('revision.tool_id')
      .getRawMany<{ count: string; toolId: string }>();
    return new Map(rows.map((row) => [row.toolId, Number(row.count)]));
  }
}

/** 模型快照：供审计 before/after 记录使用，不含任何密钥字段 */
function modelSnapshot(row: AgentModelEntity): Record<string, unknown> {
  return {
    capabilities: row.capabilities ?? {},
    contextWindow: row.contextWindow,
    key: row.key,
    maxOutput: row.maxOutput,
    modelId: row.modelId,
    priceCachedIn: Number(row.priceCachedIn ?? 0),
    priceIn: Number(row.priceIn ?? 0),
    priceOut: Number(row.priceOut ?? 0),
    providerId: row.providerId,
    status: row.status,
  };
}

/** 供应商快照：供审计 before/after 记录使用，密钥密文不进入快照 */
function providerSnapshot(
  row: AgentModelProviderEntity,
): Record<string, unknown> {
  return {
    baseUrl: row.baseUrl,
    code: row.code,
    enabled: row.enabled,
    maxRetries: row.maxRetries,
    name: row.name,
    timeoutMs: row.timeoutMs,
  };
}

/** 工具可运营配置快照：审计与版本回滚共用，不含代码契约字段 */
function toolConfigSnapshot(row: AgentToolEntity): Record<string, unknown> {
  return {
    deprecated: row.deprecated ?? false,
    description: row.description,
    enabled: row.enabled,
    owner: row.owner ?? null,
    riskLevel: row.riskLevel ?? 'low',
  };
}

/** 从 JSON 快照安全读取字符串，脏数据不转成 [object Object] */
function snapshotString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** 从 JSON 快照安全读取可空字符串 */
function snapshotNullableString(value: unknown): null | string {
  return typeof value === 'string' && value ? value : null;
}

/** 风险等级兜底，避免脏数据进入实体联合类型 */
function normalizeRisk(value: unknown): AgentToolRisk {
  return value === 'high' || value === 'medium' ? value : 'low';
}
