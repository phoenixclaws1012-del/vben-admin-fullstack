import type { StructuredToolInterface } from '@langchain/core/tools';
import type { z } from 'zod';

import { tool } from '@langchain/core/tools';

/** 工具入参 schema 的形状约束 */
type ToolSchema = z.ZodObject<Record<string, z.ZodType>>;

/** 定义工具的入参 */
export interface ToolDefinition<Schema extends ToolSchema> {
  /** 工具名，与登记表 key 一致 */
  name: string;
  /** 给模型看的说明 */
  description: string;
  /** 入参 schema */
  schema: Schema;
  /** 实际执行逻辑 */
  execute: (args: z.infer<Schema>) => Promise<unknown>;
}

/**
 * 用 LangChain 的 `tool()` 构造结构化工具。
 *
 * 全部工具走这一个出口，保证 name / description / schema 的装配方式一致；
 * 返回值是 `StructuredToolInterface`，可以直接交给 `bindTools` 或 ToolNode。
 *
 * @param definition 工具定义
 */
export function defineTool<Schema extends ToolSchema>(
  definition: ToolDefinition<Schema>,
): StructuredToolInterface {
  return tool(async (args: z.infer<Schema>) => definition.execute(args), {
    description: definition.description,
    name: definition.name,
    schema: definition.schema,
  });
}
