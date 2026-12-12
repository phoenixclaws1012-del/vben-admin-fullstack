import type { Recordable } from '@vben/types';

import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 会话：我的会话、消息列表、停止生成。
 */
/** 我的会话 */
export function getSessionList(params: Recordable<any>) {
  return requestClient.get<{ items: AgentApi.Session[]; total: number }>(
    '/agent/session/list',
    { params },
  );
}

/** 会话消息 */
export function getSessionMessages(sessionId: string) {
  return requestClient.get<{ items: AgentApi.Message[]; total: number }>(
    `/agent/session/${sessionId}/messages`,
  );
}

/** 停止生成 */
export function stopAgent(sessionId: string, runId?: string) {
  return requestClient.post<AgentApi.StopResult>(
    `/agent/chat/${sessionId}/stop`,
    { runId },
  );
}
