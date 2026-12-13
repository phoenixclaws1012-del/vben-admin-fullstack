import type { Tool } from 'ai';

import type { ToolRunContext } from '../context';

import { Injectable } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';

import { MetricCatalogService } from '../../metric/metric-catalog.service';

/** 工具实现：用上下文闭包出 AI SDK tool，便于注入数据范围与 trace */
export interface ToolImplementation {
  /** 工具 key */
  key: string;
  /** 构造 tool */
  build: (context: ToolRunContext, description: string) => Tool;
}

/**
 * 搜索指标。
 *
 * 只返回候选与口径摘要，不取数；候选按同义词命中排序。
 */
@Injectable()
export class SearchMetricsTool implements ToolImplementation {
  key = 'search_metrics';

  constructor(private readonly catalog: MetricCatalogService) {}

  build(context: ToolRunContext, description: string): Tool {
    return tool({
      description,
      execute: async ({ question }) => {
        const candidates = await this.catalog.search(question, 5);
        if (candidates.length === 0) {
          return { candidates: [], hint: '没有匹配的指标' };
        }
        context.emitStage('正在匹配指标', this.key);
        return {
          candidates: candidates.map(({ metric }) => ({
            dimensions: metric.dimensions,
            key: metric.key,
            name: metric.name,
            unit: metric.unit,
          })),
        };
      },
      inputSchema: z.object({
        question: z
          .string()
          .min(1)
          .describe('自包含的问题，例如「本月新增用户数」'),
      }),
    });
  }
}
