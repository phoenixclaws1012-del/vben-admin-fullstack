import type { StructuredToolInterface } from '@langchain/core/tools';

import type { ToolRunContext } from './context';

/** 工具实现：用运行上下文闭包出 LangChain 工具，便于注入数据范围与 trace */
export interface ToolImplementation {
  /** 工具 key */
  key: string;
  /** 构造 tool */
  build: (
    context: ToolRunContext,
    description: string,
  ) => StructuredToolInterface;
}
