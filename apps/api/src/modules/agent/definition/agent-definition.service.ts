import type {
  AgentDefinition,
  AgentDefinitionDeleteResult,
} from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { AuditContext } from '../../audit/audit-context';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../../audit/audit-context';
import { AgentAuditService } from '../../audit/audit.service';
import { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import { AgentModelEntity } from '../entities/agent-model.entity';
import { AgentRunEntity } from '../entities/agent-run.entity';
import { AgentToolEntity } from '../entities/agent-tool.entity';
import {
  AgentEvaluationService,
  EVAL_PASS_THRESHOLD,
} from '../eval/agent-evaluation.service';

/**
 * Agent 定义服务。
 *
 * 只有 `published` 参与路由；同一 key 取最大 version 作为生效版本。
 * 可见性由 `permission_scope` 决定：all / role:xxx / dept:xxx。
 */
@Injectable()
export class AgentDefinitionService {
  private readonly logger = new Logger(AgentDefinitionService.name);

  constructor(
    @InjectRepository(AgentDefinitionEntity)
    private readonly repo: Repository<AgentDefinitionEntity>,
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentToolEntity)
    private readonly tools: Repository<AgentToolEntity>,
    private readonly evaluations: AgentEvaluationService,
    @InjectRepository(AgentRunEntity)
    private readonly runs: Repository<AgentRunEntity>,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 新增一个 Agent 定义，初始为草稿。
   *
   * @param input 配置
   */
  async create(
    input: {
      description: string;
      fallbackModel?: null | string;
      key: string;
      maxSteps?: number;
      model: string;
      name: string;
      permissionScope?: string;
      routingKeywords?: string[];
      systemPrompt: string;
      timeoutMs?: number;
      tokenBudget?: number;
      toolKeys?: string[];
    },
    auditContext?: AuditContext,
  ): Promise<AgentDefinitionEntity> {
    const exists = await this.repo.findOne({ where: { key: input.key } });
    if (exists) {
      throw new ConflictException(`Agent ${input.key} 已存在`);
    }
    await this.validateReferences({
      fallbackModel: input.fallbackModel,
      model: input.model,
      permissionScope: input.permissionScope,
      toolKeys: input.toolKeys,
    });
    const saved = await this.repo.save(
      this.repo.create({
        ...input,
        fallbackModel: input.fallbackModel ?? null,
        knowledgeDomains: [],
        maxSteps: input.maxSteps ?? 5,
        permissionScope: input.permissionScope ?? 'all',
        routingKeywords: input.routingKeywords ?? [],
        status: 'draft',
        timeoutMs: input.timeoutMs ?? 90_000,
        tokenBudget: input.tokenBudget ?? 8000,
        toolKeys: input.toolKeys ?? [],
        version: 1,
      }),
    );
    await this.audit?.record({
      action: AUDIT_ACTION.DefinitionCreate,
      after: definitionSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    return saved;
  }

  /**
   * 按 ID 取一条。
   *
   * @param id 主键
   */
  async findById(id: string): Promise<AgentDefinitionEntity | null> {
    return this.repo.findOne({ where: { id } });
  }

  /**
   * 配置页列表：所有版本，按 key、版本倒序。
   */
  async listAll(): Promise<AgentDefinitionEntity[]> {
    return this.repo.find({ order: { key: 'ASC', version: 'DESC' } });
  }

  /**
   * 当前用户可路由的 Agent。
   *
   * @param user 登录用户
   */
  async listVisible(user: AuthUser): Promise<AgentDefinitionEntity[]> {
    const published = await this.repo.find({
      order: { version: 'DESC' },
      where: { status: 'published' },
    });
    const latest = new Map<string, AgentDefinitionEntity>();
    for (const item of published) {
      if (!latest.has(item.key)) latest.set(item.key, item);
    }
    return [...latest.values()].filter((item) =>
      canSee(item.permissionScope, user),
    );
  }

  /**
   * 发布指定版本：同 key 的其他版本降为 draft。
   *
   * @param id 主键
   */
  async publish(
    id: string,
    auditContext?: AuditContext,
  ): Promise<AgentDefinitionEntity> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException('定义不存在');

    const report = await this.evaluations.evaluate(found);
    if (!report.applicable) {
      this.logger.warn(
        `Agent ${found.key} v${found.version} 没有启用的 golden set，跳过发布门槛`,
      );
    } else if (report.accuracy < EVAL_PASS_THRESHOLD) {
      const first = report.failures[0];
      const detail = first
        ? `；首个失败：${first.input} → ${first.picked ?? '无'}（期望 ${first.expected.join('/') || '无'}）`
        : '';
      throw new UnprocessableEntityException(
        `golden set 未通过：${report.passed}/${report.total}，通过率 ${(report.accuracy * 100).toFixed(1)}%${detail}`,
      );
    }

    const before = definitionSnapshot(found);
    await this.repo.update({ key: found.key }, { status: 'draft' });
    found.status = 'published';
    const saved = await this.repo.save(found);
    await this.audit?.record({
      action: AUDIT_ACTION.DefinitionPublish,
      before,
      after: definitionSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    return saved;
  }

  /**
   * 删除指定版本：仅草稿可删；已发布版本需先下线，被运行中会话占用时拦截。
   *
   * @param id 主键
   */
  async remove(
    id: string,
    auditContext?: AuditContext,
  ): Promise<{ id: string }> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException('定义不存在');

    if (found.status === 'published') {
      const total = await this.repo.count({ where: { key: found.key } });
      throw new UnprocessableEntityException(
        `v${found.version} 是已发布版本，不能删除；该 key 共有 ${total} 个版本，若要整体删除请使用「删除全部版本」（DELETE /agent/definition/${id}/versions）`,
      );
    }

    const running = await this.runs.findOne({
      where: {
        agentKey: found.key,
        agentVersion: found.version,
        status: 'running',
      },
    });
    if (running) {
      throw new UnprocessableEntityException(
        `v${found.version} 有运行中的会话，请稍后再删除`,
      );
    }

    await this.repo.delete(id);
    await this.audit?.record({
      action: AUDIT_ACTION.DefinitionDeleteVersion,
      before: definitionSnapshot(found),
      after: {},
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: found.id,
      resourceKey: found.key,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    return { id };
  }

  /**
   * 删除同一 key 的全部版本。
   *
   * 守卫顺序：存在性 → 已发布版本 → 运行中会话占用；任一不通过都不删除。
   * 从属数据（评测用例等）与单版本删除保持一致，不额外级联清理。
   *
   * @param id 该 key 下任一版本的主键
   */
  async removeAllVersions(
    id: string,
    auditContext?: AuditContext,
  ): Promise<AgentDefinitionDeleteResult> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException('定义不存在');

    const versions = await this.repo.find({
      order: { version: 'ASC' },
      where: { key: found.key },
    });

    const published = versions.filter((item) => item.status === 'published');
    if (published.length > 0) {
      const labels = published.map((item) => `v${item.version}`).join('、');
      throw new UnprocessableEntityException(
        `Agent ${found.key} 还有已发布版本 ${labels}，请先下线后再删除全部版本`,
      );
    }

    const runningRuns = await this.runs.find({
      where: { agentKey: found.key, status: 'running' },
    });
    const occupiedVersions = [
      ...new Set(runningRuns.map((run) => run.agentVersion)),
    ].toSorted((a, b) => a - b);
    if (occupiedVersions.length > 0) {
      const labels = occupiedVersions.map((v) => `v${v}`).join('、');
      throw new UnprocessableEntityException(
        `以下版本有运行中的会话，请稍后再删除：${labels}`,
      );
    }

    const before = {
      versionCount: versions.length,
      versions: versions.map((item) => ({
        status: item.status,
        version: item.version,
      })),
    };
    await this.repo.delete({ key: found.key });
    await this.audit?.record({
      action: AUDIT_ACTION.DefinitionDeleteAllVersions,
      before,
      after: { deleted: versions.length },
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: found.id,
      resourceKey: found.key,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    return { deleted: versions.length, key: found.key };
  }

  /**
   * 取某个 key 当前生效的版本。
   *
   * @param key Agent key
   */
  async resolvePublished(key: string): Promise<AgentDefinitionEntity> {
    const found = await this.repo.findOne({
      order: { version: 'DESC' },
      where: { key, status: 'published' },
    });
    if (!found) throw new Error(`Agent ${key} 未发布`);
    return found;
  }

  /**
   * 取某个 key 当前生效的版本。
   *
   * @param key Agent key
   */
  async resolveVersion(
    key: string,
    version: number,
  ): Promise<AgentDefinitionEntity | null> {
    return this.repo.findOne({ where: { key, version } });
  }

  /**
   * 转契约对象。
   *
   * @param row 实体
   */
  toDto(row: AgentDefinitionEntity): AgentDefinition {
    return {
      createTime: row.createdAt.toISOString(),
      description: row.description,
      fallbackModel: row.fallbackModel,
      id: row.id,
      key: row.key,
      maxSteps: row.maxSteps,
      model: row.model,
      name: row.name,
      permissionScope: row.permissionScope,
      routingKeywords: row.routingKeywords ?? [],
      status: row.status as AgentDefinition['status'],
      systemPrompt: row.systemPrompt,
      tokenBudget: row.tokenBudget,
      timeoutMs: row.timeoutMs,
      tools: row.toolKeys ?? [],
      updateTime: row.updatedAt.toISOString(),
      version: row.version,
    };
  }

  /**
   * 下线：同 key 的所有已发布版本转回草稿；本身已是草稿时幂等返回。
   *
   * 下线不是发布，不走发布门槛，不触发 evaluate。
   *
   * @param id 主键
   */
  async unpublish(
    id: string,
    auditContext?: AuditContext,
  ): Promise<AgentDefinitionEntity> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException('定义不存在');

    // 目标已是草稿：幂等返回，不改动其它行。
    if (found.status !== 'published') return found;

    const before = definitionSnapshot(found);
    await this.repo.update({ key: found.key }, { status: 'draft' });
    found.status = 'draft';
    const saved = await this.repo.save(found);
    await this.audit?.record({
      action: AUDIT_ACTION.DefinitionUnpublish,
      before,
      after: definitionSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    return saved;
  }

  /**
   * 更新说明与预算等可编辑字段。
   *
   * @param id 主键
   * @param patch 补丁
   */
  async update(
    id: string,
    patch: Partial<AgentDefinitionEntity>,
    auditContext?: AuditContext,
  ): Promise<AgentDefinitionEntity> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException('定义不存在');

    const before = definitionSnapshot(found);
    const next = { ...found, ...patch };
    await this.validateReferences({
      fallbackModel: next.fallbackModel,
      model: next.model,
      permissionScope: next.permissionScope,
      toolKeys: next.toolKeys,
    });

    // 已发布版本不可原地改：编辑时派生下一个草稿版本，运行中的会话仍锁旧版本。
    let saved: AgentDefinitionEntity;
    if (found.status === 'published') {
      const latest = await this.repo.maximum('version', { key: found.key });
      saved = await this.repo.save(
        this.repo.create({
          description: found.description,
          fallbackModel: found.fallbackModel,
          knowledgeDomains: found.knowledgeDomains,
          key: found.key,
          maxSteps: found.maxSteps,
          model: found.model,
          name: found.name,
          permissionScope: found.permissionScope,
          routingKeywords: found.routingKeywords,
          systemPrompt: found.systemPrompt,
          timeoutMs: found.timeoutMs,
          tokenBudget: found.tokenBudget,
          toolKeys: found.toolKeys,
          ...patch,
          status: 'draft',
          version: (latest ?? found.version) + 1,
        }),
      );
    } else {
      Object.assign(found, patch);
      saved = await this.repo.save(found);
    }

    await this.audit?.record({
      action: AUDIT_ACTION.DefinitionUpdate,
      before,
      after: definitionSnapshot(saved),
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: saved.id,
      resourceKey: saved.key,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    return saved;
  }

  /**
   * 校验模型、工具与可见范围引用，避免保存出无法运行的配置。
   *
   * @param input 待校验字段
   */
  private async validateReferences(input: {
    fallbackModel?: null | string;
    model?: string;
    permissionScope?: string;
    toolKeys?: string[];
  }): Promise<void> {
    if (input.model) {
      const model = await this.models.findOne({
        where: { key: input.model, status: 1 },
      });
      if (!model)
        throw new BadRequestException(`模型 ${input.model} 不存在或已停用`);
      if (model.capabilities?.embedding)
        throw new BadRequestException(
          `模型 ${input.model} 是向量模型，不能作为 Agent 主模型`,
        );
    }
    if (input.fallbackModel) {
      const fallback = await this.models.findOne({
        where: { key: input.fallbackModel, status: 1 },
      });
      if (!fallback) {
        throw new BadRequestException(
          `兜底模型 ${input.fallbackModel} 不存在或已停用`,
        );
      }
      if (fallback.capabilities?.embedding) {
        throw new BadRequestException(
          `兜底模型 ${input.fallbackModel} 是向量模型，不能作为 Agent 模型`,
        );
      }
    }
    if (input.permissionScope !== undefined) {
      const scope = input.permissionScope.trim();
      const valid =
        scope === 'all' ||
        /^(?:role|dept):[^,]+(?:,(?:role|dept):[^,]+)*$/.test(scope);
      if (!valid) {
        throw new BadRequestException(
          '可见范围只支持 all、role:xxx 或 dept:xxx（逗号分隔）',
        );
      }
    }
    if (input.toolKeys) {
      const keys = [
        ...new Set(input.toolKeys.map((item) => item.trim())),
      ].filter(Boolean);
      if (keys.length > 8) {
        throw new BadRequestException('单个 Agent 的工具不能超过 8 个');
      }
      if (keys.length > 0) {
        const rows = await this.tools.find({
          where: { enabled: true, key: In(keys) },
        });
        if (rows.length !== keys.length) {
          const found = new Set(rows.map((row) => row.key));
          const missing = keys.filter((key) => !found.has(key));
          throw new BadRequestException(
            `工具不存在或已停用：${missing.join(', ')}`,
          );
        }
      }
    }
  }
}

/**
 * 定义快照：供审计 before/after 记录使用。
 *
 * `systemPrompt` 由审计服务统一脱敏为长度 + 摘要，这里保留原始字段名。
 */
function definitionSnapshot(
  row: AgentDefinitionEntity,
): Record<string, unknown> {
  return {
    description: row.description,
    fallbackModel: row.fallbackModel,
    key: row.key,
    maxSteps: row.maxSteps,
    model: row.model,
    name: row.name,
    permissionScope: row.permissionScope,
    routingKeywords: row.routingKeywords ?? [],
    status: row.status,
    systemPrompt: row.systemPrompt,
    timeoutMs: row.timeoutMs,
    tokenBudget: row.tokenBudget,
    toolKeys: row.toolKeys ?? [],
    version: row.version,
  };
}

/**
 * 判断用户是否在定义的可见范围内。
 *
 * @param scope `all` / `role:a,role:b` / `dept:x`
 * @param user 登录用户
 */
export function canSee(scope: string, user: AuthUser): boolean {
  // 超管不受可见范围限制：否则 role:admin / dept:x 这类范围会把 super 挡在外面。
  if (user.roles?.includes('super')) return true;
  const tokens = String(scope ?? 'all')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (tokens.length === 0 || tokens.includes('all')) return true;
  return tokens.some((token) => {
    if (token.startsWith('role:')) {
      return user.roles?.includes(token.slice(5)) ?? false;
    }
    if (token.startsWith('dept:')) {
      return user.deptId === token.slice(5);
    }
    return false;
  });
}
