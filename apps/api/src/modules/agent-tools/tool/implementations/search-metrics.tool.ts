import type { StructuredToolInterface } from '@langchain/core/tools';

import type { ToolRunContext } from '../context';
import type { ToolImplementation } from '../types';

import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { MetricCatalogService } from '../../metric/metric-catalog.service';
import { defineTool } from '../define-tool';

/**
 * 搜索指标。
 *
 * 只返回候选与口径摘要，不取数；候选按同义词命中排序。
 */
@Injectable()
export class SearchMetricsTool implements ToolImplementation {
  key = 'search_metrics';

  constructor(private readonly catalog: MetricCatalogService) {}

  build(context: ToolRunContext, description: string): StructuredToolInterface {
    return defineTool({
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
      name: this.key,
      schema: z.object({
        question: z
          .string()
          .min(1)
          .describe('自包含的问题，例如「本月新增用户数」'),
      }),
    });
  }
}
