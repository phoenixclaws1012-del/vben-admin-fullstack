import type { AgentStatus, AgentToolReference } from '@vben/contracts';

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentDefinitionEntity } from '../agent-core/entities/agent-definition.entity';
import { AgentToolEntity } from '../agent-core/entities/agent-tool.entity';

/**
 * 工具引用反查。
 *
 * 按工具 key 在 `sys_agent_definition.tool_keys`（jsonb）中做包含判断，
 * draft 与 published 都纳入；按 key、version 排序。
 */
@Injectable()
export class ToolReferenceService {
  constructor(
    @InjectRepository(AgentToolEntity)
    private readonly toolRepo: Repository<AgentToolEntity>,
    @InjectRepository(AgentDefinitionEntity)
    private readonly definitionRepo: Repository<AgentDefinitionEntity>,
  ) {}

  /**
   * 查出引用该工具的全部 Agent 定义。
   *
   * @param toolId 工具主键
   */
  async listByToolId(toolId: string): Promise<AgentToolReference[]> {
    const tool = await this.toolRepo.findOne({ where: { id: toolId } });
    if (!tool) {
      throw new NotFoundException('工具不存在或已删除');
    }

    const rows = await this.definitionRepo
      .createQueryBuilder('definition')
      .where('definition.tool_keys @> CAST(:json AS jsonb)', {
        json: JSON.stringify([tool.key]),
      })
      .orderBy('definition.key', 'ASC')
      .addOrderBy('definition.version', 'ASC')
      .getMany();

    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      status: row.status as AgentStatus,
      version: row.version,
    }));
  }
}
