import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 变更记录（只读审计）。
 */
/** Agent 变更记录列表（只读审计），按创建时间倒序 */
export function getAuditLogList(params: AgentApi.AuditLogListParams) {
  return requestClient.get<{ items: AgentApi.AuditLog[]; total: number }>(
    '/agent/audit/list',
    { params },
  );
}
