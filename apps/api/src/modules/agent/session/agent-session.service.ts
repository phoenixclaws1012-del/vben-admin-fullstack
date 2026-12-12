import type { AgentSessionState } from './session-key';

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Like, Repository } from 'typeorm';

import { RedisService } from '../../../redis/redis.service';
import { AgentDefinitionEntity } from '../entities/agent-definition.entity';
import { AgentMessageEntity } from '../entities/agent-message.entity';
import { AgentSessionEntity } from '../entities/agent-session.entity';
import {
  LOCK_TTL_SECONDS,
  lockKey,
  RECENT_MESSAGE_LIMIT,
  recentKey,
  STATE_TTL_SECONDS,
  stateKey,
} from './session-key';

/** 摘要结果，覆盖旧摘要而不是追加 */
export interface AgentSummary {
  /** 结论 */
  conclusions: string;
  /** 未解决项 */
  openItems: string[];
  /** 已确认事实 */
  confirmedFacts: Record<string, unknown>;
}

/**
 * 会话服务。
 *
 * 读写规则：状态先写 Redis 再写 PG，读 Redis 未命中时回落到 PG；
 * 同一会话的并发请求用 Redis 锁串行，避免两个 run 同时改 state。
 */
@Injectable()
export class AgentSessionService {
  private readonly logger = new Logger(AgentSessionService.name);

  constructor(
    @InjectRepository(AgentSessionEntity)
    private readonly sessions: Repository<AgentSessionEntity>,
    @InjectRepository(AgentMessageEntity)
    private readonly messages: Repository<AgentMessageEntity>,
    private readonly redis: RedisService,
  ) {}

  /**
   * 追加一条消息。
   *
   * @param input 消息内容
   */
  async appendMessage(input: {
    inputTokens?: null | number;
    model?: null | string;
    outputTokens?: null | number;
    parts: Record<string, unknown>[];
    role: 'assistant' | 'system' | 'user';
    runId?: null | string;
    sessionId: string;
  }): Promise<AgentMessageEntity> {
    const saved = await this.messages.save(
      this.messages.create({
        inputTokens: input.inputTokens ?? null,
        model: input.model ?? null,
        outputTokens: input.outputTokens ?? null,
        parts: input.parts,
        role: input.role,
        runId: input.runId ?? null,
        sessionId: input.sessionId,
      }),
    );
    await this.pushRecent(input.sessionId, saved.id);
    return saved;
  }

  /**
   * 统计会话消息数，用于触发摘要。
   *
   * @param sessionId 会话 ID
   */
  async countMessages(sessionId: string): Promise<number> {
    return this.messages.count({ where: { sessionId } });
  }

  /**
   * 新建会话并锁定 Agent 版本。
   *
   * @param userId 当前用户
   * @param definition 命中的定义
   * @param question 首轮问题，用于生成标题
   * @param replayOfRunId 重放溯源：由哪条原运行重放而来，普通会话为空
   */
  async create(
    userId: string,
    definition: AgentDefinitionEntity,
    question: string,
    replayOfRunId?: null | string,
  ): Promise<AgentSessionEntity> {
    const created = await this.sessions.save(
      this.sessions.create({
        agentKey: definition.key,
        agentVersion: definition.version,
        lastActiveAt: new Date(),
        replayOfRunId: replayOfRunId ?? null,
        state: {},
        title: this.toTitle(question),
        userId,
      }),
    );
    this.logger.log(`创建会话 ${created.id}，agent=${definition.key}`);
    return created;
  }

  /**
   * 按 ID 取会话，同时校验归属。
   *
   * @param id 会话 ID
   * @param userId 当前用户
   */
  async findOwned(id: string, userId: string): Promise<AgentSessionEntity> {
    const found = await this.sessions.findOne({ where: { id, userId } });
    if (!found) throw new Error('session not found');
    return found;
  }

  /**
   * 会话列表，只返回当前用户自己的会话。
   *
   * @param userId 用户 ID
   * @param page 页码
   * @param pageSize 每页条数
   * @param keyword 标题关键词
   */
  async list(
    userId: string,
    page: number,
    pageSize: number,
    keyword?: string,
  ): Promise<{ items: AgentSessionEntity[]; total: number }> {
    const where = keyword
      ? { title: Like(`%${keyword}%`), userId }
      : { userId };
    const [items, total] = await this.sessions.findAndCount({
      order: { lastActiveAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      where,
    });
    return { items, total };
  }

  /**
   * 按会话读全量消息，供用户展开历史或刷新后回放。
   *
   * @param sessionId 会话 ID
   * @param limit 最多返回条数，默认 200
   */
  async listMessages(
    sessionId: string,
    limit = 200,
  ): Promise<AgentMessageEntity[]> {
    return this.messages.find({
      order: { createdAt: 'ASC' },
      take: limit,
      where: { sessionId },
    });
  }

  /**
   * 读取会话状态：Redis 优先，未命中回落到 PG 并回填。
   *
   * @param session 会话实体
   */
  async loadState(session: AgentSessionEntity): Promise<AgentSessionState> {
    const cached = await this.redis.getJson<AgentSessionState>(
      stateKey(session.id),
    );
    if (cached && typeof cached === 'object') return cached;
    const state = (session.state ?? {}) as unknown as AgentSessionState;
    const normalized: AgentSessionState = {
      facts: state.facts ?? {},
      lastConclusion: state.lastConclusion,
      updatedAt: state.updatedAt,
    };
    await this.redis.setJson(
      stateKey(session.id),
      normalized,
      STATE_TTL_SECONDS,
    );
    return normalized;
  }

  /**
   * 抢会话锁，拿不到说明同会话已有 run 在跑。
   *
   * @param sessionId 会话 ID
   * @param owner 持有者标识，便于排查
   * @returns 是否抢到
   */
  async lock(sessionId: string, owner: string): Promise<boolean> {
    return this.redis.setIfAbsent(lockKey(sessionId), owner, LOCK_TTL_SECONDS);
  }

  /**
   * 追加最近消息 ID，只保留 6 条。
   *
   * @param sessionId 会话 ID
   * @param messageId 消息 ID
   */
  async pushRecent(sessionId: string, messageId: string): Promise<void> {
    const key = recentKey(sessionId);
    await this.redis.rpush(key, messageId);
    await this.redis.ltrim(key, -RECENT_MESSAGE_LIMIT, -1);
    await this.redis.expire(key, STATE_TTL_SECONDS);
  }

  /**
   * 读取最近消息 ID，按时间正序。
   *
   * @param sessionId 会话 ID
   */
  async recentIds(sessionId: string): Promise<string[]> {
    return this.redis.lrange(recentKey(sessionId), 0, -1);
  }

  /**
   * 取得或新建会话。
   *
   * @param sessionId 前端传入的会话 ID，为空则新建
   * @param userId 当前用户
   * @param definition 命中的定义
   * @param question 首轮问题，用于生成标题
   */
  async resolve(
    sessionId: string | undefined,
    userId: string,
    definition: AgentDefinitionEntity,
    question: string,
  ): Promise<AgentSessionEntity> {
    if (sessionId) {
      const found = await this.sessions.findOne({
        where: { id: sessionId, userId },
      });
      if (found) {
        await this.touch(found.id);
        return found;
      }
    }
    const created = await this.sessions.save(
      this.sessions.create({
        agentKey: definition.key,
        agentVersion: definition.version,
        lastActiveAt: new Date(),
        state: {},
        title: this.toTitle(question),
        userId,
      }),
    );
    this.logger.log(`创建会话 ${created.id}，agent=${definition.key}`);
    return created;
  }

  /**
   * 写回状态：Redis 续期 + PG 落库。
   *
   * @param sessionId 会话 ID
   * @param state 新状态
   */
  async saveState(sessionId: string, state: AgentSessionState): Promise<void> {
    const next = { ...state, updatedAt: new Date().toISOString() };
    await this.redis.setJson(stateKey(sessionId), next, STATE_TTL_SECONDS);
    await this.sessions.update(sessionId, {
      state: next,
    });
  }

  /**
   * 覆盖式保存摘要。
   *
   * @param sessionId 会话 ID
   * @param summary 摘要文本
   * @param untilMessageId 覆盖到的消息 ID
   */
  async saveSummary(
    sessionId: string,
    summary: string,
    untilMessageId: null | string,
  ): Promise<void> {
    await this.sessions.update(sessionId, {
      summary,
      summaryUntilMessageId: untilMessageId,
    });
  }

  /**
   * 更新最近活跃时间。
   *
   * @param sessionId 会话 ID
   */
  async touch(sessionId: string): Promise<void> {
    await this.sessions.update(sessionId, { lastActiveAt: new Date() });
  }

  /**
   * 释放会话锁。
   *
   * @param sessionId 会话 ID
   */
  async unlock(sessionId: string): Promise<void> {
    await this.redis.del(lockKey(sessionId));
  }

  /**
   * 首轮问题截断成标题。
   *
   * @param question 原始问题
   */
  private toTitle(question: string): string {
    const text = String(question ?? '').trim();
    if (!text) return '新会话';
    return text.length > 40 ? `${text.slice(0, 40)}…` : text;
  }
}
