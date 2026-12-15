import type { StructuredToolInterface } from '@langchain/core/tools';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { ToolRunContext } from './context';
import type { ToolImplementation } from './types';

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { AgentToolEntity } from '../../agent/entities/agent-tool.entity';
import { MenuService } from '../../menu/menu.service';
import { ClarifyTool } from './implementations/clarify.tool';
import { DescribeMetricTool } from './implementations/describe-metric.tool';
import { QueryMetricTool } from './implementations/query-metric.tool';
import { RenderChartTool } from './implementations/render-chart.tool';
import { SearchKnowledgeTool } from './implementations/search-knowledge.tool';
import { SearchMetricsTool } from './implementations/search-metrics.tool';

/**
 * 工具注册表。
 *
 * 库里存的是「登记信息」，代码里存的是「实现」：
 * 只有两边都有、且 `enabled=true` 的工具才会交给模型，
 * 这样运营可以关工具，但改不了工具行为。
 */
@Injectable()
export class ToolRegistryService {
  private readonly implementations = new Map<string, ToolImplementation>();

  private readonly logger = new Logger(ToolRegistryService.name);

  constructor(
    @InjectRepository(AgentToolEntity)
    private readonly repo: Repository<AgentToolEntity>,
    private readonly menus: MenuService,
    searchMetrics: SearchMetricsTool,
    describeMetric: DescribeMetricTool,
    queryMetric: QueryMetricTool,
    renderChart: RenderChartTool,
    clarify: ClarifyTool,
    searchKnowledge: SearchKnowledgeTool,
  ) {
    for (const implementation of [
      searchMetrics,
      describeMetric,
      queryMetric,
      renderChart,
      clarify,
      searchKnowledge,
    ]) {
      this.implementations.set(implementation.key, implementation);
    }
  }

  /**
   * 按 Agent 的工具白名单构造 tools。
   *
   * 每个工具的 execute 已经闭包了本次运行的用户、数据范围与 trace，
   * 模型拿到的只有工具名和入参 schema。
   *
   * @param keys 白名单
   * @param context 运行上下文
   */
  async build(
    keys: string[],
    context: ToolRunContext,
  ): Promise<Record<string, StructuredToolInterface>> {
    if (keys.length === 0) return {};
    const rows = await this.repo.find({
      where: { enabled: true, key: In(keys) },
    });
    const codes = await this.menus.codesForUser(context.user.roles ?? []);
    const tools: Record<string, StructuredToolInterface> = {};
    for (const row of rows) {
      if (row.permissionCode && !codes.includes(row.permissionCode)) {
        continue;
      }
      const implementation = this.implementations.get(row.key);
      if (!implementation) {
        this.logger.warn(`工具 ${row.key} 已登记但没有实现，跳过`);
        continue;
      }
      tools[row.key] = implementation.build(context, row.description);
    }
    return tools;
  }

  /**
   * 取单个工具实现构造出的 LangChain 工具（试运行用）。
   *
   * 不改动 `build` 的批量构造与权限过滤语义；登记表里有实现才返回，
   * 否则返回 `undefined`，由调用方给出稳定错误文案。
   *
   * @param key 工具 key
   * @param context 试运行干跑上下文
   * @param description 工具说明
   */
  buildOne(
    key: string,
    context: ToolRunContext,
    description: string,
  ): StructuredToolInterface | undefined {
    const implementation = this.implementations.get(key);
    if (!implementation) return undefined;
    return implementation.build(context, description);
  }

  /**
   * 取工具说明，拼进上下文静态层。
   *
   * @param keys 白名单
   */
  async describe(
    user: AuthUser,
    keys: string[],
  ): Promise<{ description: string; key: string }[]> {
    if (keys.length === 0) return [];
    const rows = await this.repo.find({
      order: { key: 'ASC' },
      where: { enabled: true, key: In(keys) },
    });
    const codes = await this.menus.codesForUser(user.roles ?? []);
    return rows
      .filter(
        (row) => !row.permissionCode || codes.includes(row.permissionCode),
      )
      .map((row) => ({ description: row.description, key: row.key }));
  }
}
