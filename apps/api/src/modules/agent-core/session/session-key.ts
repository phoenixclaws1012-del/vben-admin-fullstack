/**
 * 会话在 Redis 里的键与 TTL。
 *
 * Redis 只放热状态，PostgreSQL 是唯一事实来源：Redis 丢了可以从
 * `sys_agent_session.state` 恢复，锁与最近消息列表丢了大不了重建。
 */

/** 会话状态（槽位 + 上一轮结论） */
export interface AgentSessionState {
  /** 已确认槽位：指标、时间范围、维度、过滤条件 */
  facts: Record<string, unknown>;
  /** 上一轮结论，给下一轮做指代消解 */
  lastConclusion?: string;
  /** 状态更新时间，ISO 字符串 */
  updatedAt?: string;
}

/** 状态键 */
export const stateKey = (sessionId: string) =>
  `agent:session:${sessionId}:state`;

/** 最近消息 ID 列表 */
export const recentKey = (sessionId: string) =>
  `agent:session:${sessionId}:recent`;

/** 单会话串行锁 */
export const lockKey = (sessionId: string) => `agent:session:${sessionId}:lock`;

/** 单个 run 的 chunk 日志，续流用 */
export const runChunksKey = (runId: string) => `agent:run:${runId}:chunks`;

/** 会话当前活跃 run */
export const activeRunKey = (sessionId: string) =>
  `agent:session:${sessionId}:active-run`;

/** 启动取消标记 */
export const cancelKey = (runId: string) => `agent:run:${runId}:cancel`;

/** 热状态保留 2 小时，读写续期 */
export const STATE_TTL_SECONDS = 2 * 60 * 60;

/** 锁最多持有 60 秒，结束释放 */
export const LOCK_TTL_SECONDS = 60;

/** chunk 日志保留 10 分钟，最多 2000 条 */
export const CHUNK_TTL_SECONDS = 10 * 60;
export const CHUNK_MAX_LENGTH = 2000;

/** 最近消息保留条数 */
export const RECENT_MESSAGE_LIMIT = 6;
