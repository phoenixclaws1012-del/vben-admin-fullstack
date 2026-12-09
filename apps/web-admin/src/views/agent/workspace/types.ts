import type { UIMessage } from 'ai';

import type { AgentDataParts, AgentMessageMetadata } from '@vben/contracts';

/**
 * 前端消息类型。
 *
 * 与后端 `AgentRuntimeService` 的 UIMessage 泛型保持一致：
 * metadata 带 traceId，data parts 带 stage / artifact / error。
 */
export type AgentUIMessage = UIMessage<AgentMessageMetadata, AgentDataParts>;
