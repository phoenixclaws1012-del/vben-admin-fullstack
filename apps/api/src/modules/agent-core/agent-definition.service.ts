import type { AgentDefinition } from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';

import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentDefinitionEntity } from './entities/agent-definition.entity';

/**
 * Agent 定义服务。
 *
 * 只有 `published` 参与路由；同一 key 取最大 version 作为生效版本。
 * 可见性由 `permission_scope` 决定：all / role:xxx / dept:xxx。
 */
@Injectable()
export class AgentDefinitionService {
  constructor(
    @InjectRepository(AgentDefinitionEntity)
    private readonly repo: Repository<AgentDefinitionEntity>,
  ) {}

  /**
   * 新增一个 Agent 定义，初始为草稿。
   *
   * @param input 配置
   */
  async create(input: {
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
  }): Promise<AgentDefinitionEntity> {
    const exists = await this.repo.findOne({ where: { key: input.key } });
    if (exists) {
      throw new ConflictException(`Agent ${input.key} 已存在`);
    }
    return this.repo.save(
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
  async publish(id: string): Promise<AgentDefinitionEntity> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new Error('定义不存在');
    await this.repo.update({ key: found.key }, { status: 'draft' });
    found.status = 'published';
    return this.repo.save(found);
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
   * 更新说明与预算等可编辑字段。
   *
   * @param id 主键
   * @param patch 补丁
   */
  async update(
    id: string,
    patch: Partial<AgentDefinitionEntity>,
  ): Promise<AgentDefinitionEntity> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new Error('定义不存在');
    Object.assign(found, patch);
    return this.repo.save(found);
  }
}

/**
 * 判断用户是否在定义的可见范围内。
 *
 * @param scope `all` / `role:a,role:b` / `dept:x`
 * @param user 登录用户
 */
export function canSee(scope: string, user: AuthUser): boolean {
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
