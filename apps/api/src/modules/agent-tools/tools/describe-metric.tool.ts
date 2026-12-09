import type { Tool } from 'ai';

import type { MetricCatalogService } from '../metric-catalog.service';
import type { ToolRunContext } from '../tool-context';
import type { ToolImplementation } from './search-metrics.tool';

import { Injectable } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';

/**
 * 查看指标口径。
 *
 * 用于回答「这个指标怎么算」「有哪些维度」，不返回数值。
 */
@Injectable()
export class DescribeMetricTool implements ToolImplementation {
  key = 'describe_metric';

  constructor(private readonly catalog: MetricCatalogService) {}

  build(_context: ToolRunContext, description: string): Tool {
    return tool({
      description,
      execute: async ({ key }) => {
        const metric = await this.catalog.findByKey(key);
        return {
          dimensions: metric.dimensions,
          expression: metric.expression,
          key: metric.key,
          name: metric.name,
          timeField: metric.timeField,
          unit: metric.unit,
        };
      },
      inputSchema: z.object({
        key: z.string().min(1).describe('指标 key，例如 new_users'),
      }),
    });
  }
}
