import type { StructuredToolInterface } from '@langchain/core/tools';

import type { AgentArtifact } from '@vben/contracts';

import type { ToolRunContext } from '../context';
import type { ToolImplementation } from '../types';

import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { defineTool } from '../define-tool';

/**
 * 维度值转文本，非标量一律显示「未知」，避免 [object Object]。
 *
 * @param value 原始值
 */
function toText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '未知';
}

/**
 * 生成图表描述。
 *
 * 输入是 `query_metric` 返回的 artifactId，图表数据从落库结果读，
 * 不让模型复述数字；输出只到极简 spec，ECharts option 由前端映射。
 */
@Injectable()
export class RenderChartTool implements ToolImplementation {
  key = 'render_chart';

  build(context: ToolRunContext, description: string): StructuredToolInterface {
    return defineTool({
      description,
      execute: async ({ artifactId, dimension, markType, measure }) => {
        const artifact = await context.loadArtifact(artifactId);
        if (!artifact) return { error: '查询结果已过期，请重新取数' };

        const categories = artifact.rows.map((row) =>
          toText(row[dimension] ?? row.dimension),
        );
        const data = artifact.rows.map((row) =>
          Number(row[measure] ?? row.value ?? 0),
        );
        const spec = {
          categories,
          dimension,
          markType,
          measures: [measure],
          series: [{ data, name: measure }],
        };
        // 图表 spec 落库，刷新回放时从 payload 还原；流里仍实时推给前端
        const savedChartId = await context.saveArtifact({
          payload: spec,
          rowCount: categories.length,
          type: 'chart',
        });
        const chart: AgentArtifact = {
          artifactId: savedChartId,
          ...spec,
          type: 'chart',
        } as AgentArtifact;
        context.emitArtifact(chart);
        return { artifactId, spec };
      },
      name: this.key,
      schema: z.object({
        artifactId: z.string().describe('query_metric 返回的 artifactId'),
        dimension: z.string().default('dimension').describe('维度字段名'),
        markType: z
          .enum(['bar', 'line', 'pie'])
          .describe('对比用 bar、趋势用 line、占比用 pie'),
        measure: z.string().default('value').describe('度量字段名'),
      }),
    });
  }
}
