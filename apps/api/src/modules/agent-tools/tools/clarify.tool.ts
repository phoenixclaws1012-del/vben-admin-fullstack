import type { Tool } from 'ai';

import type { ToolRunContext } from '../tool-context';
import type { ToolImplementation } from './search-metrics.tool';

import { Injectable } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';

/**
 * 反问补充信息。
 *
 * 一次运行最多反问一次：缺少指标或时间范围时才用，
 * 能按默认口径回答时不要反问，避免来回拉扯。
 */
@Injectable()
export class ClarifyTool implements ToolImplementation {
  key = 'clarify';

  build(context: ToolRunContext, description: string): Tool {
    return tool({
      description,
      execute: async ({ question }) => {
        if (context.clarify.used) {
          return {
            asked: false,
            question: '请补充要查询的指标或时间范围',
          };
        }
        context.clarify.used = true;
        context.emitStage('需要补充信息', this.key);
        return { asked: true, question };
      },
      inputSchema: z.object({
        question: z.string().min(1).describe('要反问用户的一句话'),
      }),
    });
  }
}
