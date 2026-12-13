import type { Tool } from 'ai';

import type { ToolRunContext } from '../context';
import type { ToolImplementation } from './search-metrics.tool';

import { Injectable } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';

import { MetricCatalogService } from '../../metric/metric-catalog.service';
import { policyFor } from '../../metric/metric-scope-policy';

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
        const minCellSize = policyFor(metric.sourceTable).minCellSize;
        return {
          aggregation: metric.aggregation,
          comparisons: ['none', 'previous_period', 'previous_year'],
          dimensions: metric.dimensions,
          expression: metric.expression,
          filters: metric.filters,
          grains: ['day', 'week', 'month'],
          key: metric.key,
          measure: metric.measure,
          minCellSize,
          name: metric.name,
          note:
            minCellSize > 0
              ? `按披露策略，涉及人数少于 ${minCellSize} 人的分组不返回`
              : '该表未启用披露控制',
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
