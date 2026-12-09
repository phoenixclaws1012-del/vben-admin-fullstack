import type { UIMessageChunk } from 'ai';

import { Injectable, Logger } from '@nestjs/common';

import { RedisService } from '../../../redis/redis.service';
import {
  activeRunKey,
  cancelKey,
  CHUNK_MAX_LENGTH,
  CHUNK_TTL_SECONDS,
  runChunksKey,
} from '../session/session-key';

/** 活跃 run 的句柄 */
interface RunHandle {
  /** 取消信号 */
  controller: AbortController;
  /** 会话 */
  sessionId: string;
  /** 续流订阅者 */
  subscribers: Set<(chunk: null | UIMessageChunk) => void>;
  /** 是否已结束 */
  ended: boolean;
}

/**
 * 流式运行注册表。
 *
 * 一个 run 的 chunk 既发给当前 HTTP 响应，也追加进 Redis 列表；
 * 断线后 `resume` 先回放已产出的 chunk，再接上实时订阅。
 * 停止不是断连接：这里存着 AbortController，stop 接口能真正让模型停下。
 */
@Injectable()
export class AgentStreamHub {
  private readonly logger = new Logger(AgentStreamHub.name);

  private readonly runs = new Map<string, RunHandle>();

  private readonly sessionActive = new Map<string, string>();

  constructor(private readonly redis: RedisService) {}

  /**
   * 登记一个 run。
   *
   * @param runId run ID
   * @param sessionId 会话 ID
   */
  begin(runId: string, sessionId: string): AbortController {
    const controller = new AbortController();
    this.runs.set(runId, {
      controller,
      ended: false,
      sessionId,
      subscribers: new Set(),
    });
    this.sessionActive.set(sessionId, runId);
    void this.redis.set(activeRunKey(sessionId), runId, CHUNK_TTL_SECONDS);
    return controller;
  }

  /**
   * 结束 run：通知订阅者并清理内存。
   *
   * @param runId run ID
   */
  async finish(runId: string): Promise<void> {
    const handle = this.runs.get(runId);
    if (!handle) return;
    handle.ended = true;
    for (const subscriber of handle.subscribers) {
      try {
        subscriber(null);
      } catch {
        // 忽略
      }
    }
    handle.subscribers.clear();
    this.runs.delete(runId);
    this.sessionActive.delete(handle.sessionId);
    await this.redis.del(activeRunKey(handle.sessionId));
  }

  /**
   * 当前实例里是否有这个 run。
   *
   * @param runId run ID
   */
  isActive(runId: string): boolean {
    return this.runs.has(runId);
  }

  /**
   * 是否已被要求取消。
   *
   * @param runId run ID
   */
  async isCancelled(runId: string): Promise<boolean> {
    return (await this.redis.get(cancelKey(runId))) !== null;
  }

  /**
   * 发布一个 chunk：落 Redis、通知订阅者。
   *
   * @param runId run ID
   * @param chunk UI chunk
   */
  async publish(runId: string, chunk: UIMessageChunk): Promise<void> {
    const key = runChunksKey(runId);
    await this.redis.rpush(key, JSON.stringify(chunk));
    await this.redis.ltrim(key, -CHUNK_MAX_LENGTH, -1);
    await this.redis.expire(key, CHUNK_TTL_SECONDS);
    const handle = this.runs.get(runId);
    if (handle) {
      for (const subscriber of handle.subscribers) {
        try {
          subscriber(chunk);
        } catch (error) {
          this.logger.warn(`续流订阅者异常：${String(error)}`);
        }
      }
    }
  }

  /**
   * 读已产出的 chunk，用于回放。
   *
   * @param runId run ID
   */
  async replay(runId: string): Promise<UIMessageChunk[]> {
    const rows = await this.redis.lrange(runChunksKey(runId), 0, -1);
    const chunks: UIMessageChunk[] = [];
    for (const row of rows) {
      try {
        chunks.push(JSON.parse(row) as UIMessageChunk);
      } catch {
        // 半截 JSON 直接跳过，不影响后续
      }
    }
    return chunks;
  }

  /**
   * 停止指定 run。
   *
   * @param runId run ID
   */
  async stop(runId: string): Promise<boolean> {
    const handle = this.runs.get(runId);
    if (!handle) {
      // 运行不在本实例：仍写取消标记，runtime 每步会检查，最迟下一步停
      await this.redis.set(cancelKey(runId), '1', CHUNK_TTL_SECONDS);
      return true;
    }
    await this.redis.set(cancelKey(runId), '1', CHUNK_TTL_SECONDS);
    handle.controller.abort();
    return true;
  }

  /**
   * 停止会话当前活跃 run。
   *
   * @param sessionId 会话 ID
   */
  async stopActive(sessionId: string): Promise<null | string> {
    const runId =
      this.sessionActive.get(sessionId) ??
      (await this.redis.get(activeRunKey(sessionId)));
    if (!runId) return null;
    await this.stop(runId);
    return runId;
  }

  /**
   * 订阅后续 chunk，返回取消订阅函数。
   *
   * @param runId run ID
   * @param listener 监听器，收到 null 表示结束
   */
  subscribe(
    runId: string,
    listener: (chunk: null | UIMessageChunk) => void,
  ): () => void {
    const handle = this.runs.get(runId);
    if (!handle || handle.ended) {
      listener(null);
      return () => {};
    }
    handle.subscribers.add(listener);
    return () => handle.subscribers.delete(listener);
  }
}
