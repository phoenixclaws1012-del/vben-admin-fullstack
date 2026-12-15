import type { StructuredToolInterface } from '@langchain/core/tools';

import type { ToolRunContext } from '../context';
import type { ToolImplementation } from '../types';

import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { defineTool } from '../define-tool';

/**
 * 反问补充信息。
 *
 * 一次运行最多反问一次：缺少指标或时间范围时才用，
 * 能按默认口径回答时不要反问，避免来回拉扯。
 */
@Injectable()
export class ClarifyTool implements ToolImplementation {
  key = 'clarify';

  build(context: ToolRunContext, description: string): StructuredToolInterface {
    return defineTool({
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
      name: this.key,
      schema: z.object({
        question: z.string().min(1).describe('要反问用户的一句话'),
      }),
    });
  }
}
