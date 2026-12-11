import type { AuthUser } from '../../common/current-user.decorator';

/** 审计记录所需的请求上下文：操作人、来源 IP、请求 ID */
export interface AuditContext {
  /** 操作人用户 ID */
  actorId: null | string;
  /** 操作人昵称（缺省回退用户名） */
  actorName: null | string;
  /** 请求来源 IP */
  ip: null | string;
  /** 请求追踪 ID（x-request-id） */
  requestId: null | string;
}

/** 无登录上下文时的空审计上下文 */
export const EMPTY_AUDIT_CONTEXT: AuditContext = {
  actorId: null,
  actorName: null,
  ip: null,
  requestId: null,
};

/**
 * 从 Express 请求提取审计上下文。
 *
 * IP 与 requestId 口径与 `log.interceptor`、全局异常过滤器一致：
 * IP 取 `request.ip ?? request.socket.remoteAddress`；requestId 取请求头
 * `x-request-id`。不另造一套请求上下文。
 */
export function buildAuditContext(request: {
  headers?: Record<string, unknown>;
  ip?: string;
  socket?: { remoteAddress?: string };
  user?: AuthUser;
}): AuditContext {
  const user = request.user;
  const headerRequestId = request.headers?.['x-request-id'];
  return {
    actorId: user?.id ?? null,
    actorName: user?.name || user?.username || null,
    ip: request.ip ?? request.socket?.remoteAddress ?? null,
    requestId:
      typeof headerRequestId === 'string' && headerRequestId
        ? headerRequestId
        : null,
  };
}
