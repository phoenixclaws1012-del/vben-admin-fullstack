import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RedisService } from '../../../redis/redis.service';
import { AgentQuotaException } from './agent-quota.exception';

/** 配额阈值（0 或负数表示不限制） */
interface QuotaLimits {
  requests: number;
  tokens: number;
  cost: number;
}

/**
 * 对话链路每日配额。
 *
 * 三个维度：
 * - requests：`user_id + 自然日` 对话请求次数；
 * - tokens：`user_id + 自然日` 输入 + 输出 token 合计；
 * - cost：`agent_key + 自然日` 折算成本（口径复用 run 成本公式）。
 *
 * 计数放在 Redis，键带自然日后缀，TTL 到次日零点后 2 小时，跨天自然重置。
 * 超限时请求维度在原子自增后回滚；Redis 不可用时 **fail-open**：放行并记 warn，
 * 不因缓存故障阻断对话可用性。
 */
@Injectable()
export class AgentQuotaService {
  private readonly logger = new Logger(AgentQuotaService.name);

  /** 预占请求数的 Lua：自增后比较，超限回滚本次自增，避免先读后写被并发绕过 */
  private readonly reserveScript = `
local current = redis.call('INCRBY', KEYS[1], ARGV[1])
if current > tonumber(ARGV[2]) then
  redis.call('DECRBY', KEYS[1], ARGV[1])
  return -1
end
redis.call('EXPIRE', KEYS[1], ARGV[3])
return current
`;

  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 进入对话前预检 token 与成本预算（只读当前用量，不预占）。
   *
   * @param userId 当前用户 id
   * @param agentKey 本次命中的 Agent key
   */
  async assertBudget(userId: string, agentKey: string): Promise<void> {
    const limits = this.limits();

    if (limits.tokens > 0) {
      const used = await this.readNumber(this.tokenKey(userId));
      if (used >= limits.tokens) {
        throw new AgentQuotaException(
          { dimension: 'tokens', limit: limits.tokens, used },
          this.retryAfterSeconds(),
        );
      }
    }

    if (limits.cost > 0) {
      const used = await this.readNumber(this.costKey(agentKey));
      if (used >= limits.cost) {
        throw new AgentQuotaException(
          { dimension: 'cost', limit: limits.cost, used },
          this.retryAfterSeconds(),
        );
      }
    }
  }

  /**
   * 运行结束后按实际用量累加 token 与成本（best-effort，失败不阻断）。
   *
   * @param userId 当前用户 id
   * @param agentKey 本次 Agent key
   * @param tokens 本次输入 + 输出 token 合计
   * @param cost 本次折算成本
   */
  async recordUsage(
    userId: string,
    agentKey: string,
    tokens: number,
    cost: number,
  ): Promise<void> {
    try {
      if (tokens > 0) {
        await this.redis.incrBy(this.tokenKey(userId), Math.trunc(tokens));
        await this.redis.expire(this.tokenKey(userId), this.ttlSeconds());
      }
      if (cost > 0) {
        await this.redis.incrByFloat(this.costKey(agentKey), cost);
        await this.redis.expire(this.costKey(agentKey), this.ttlSeconds());
      }
    } catch (error) {
      this.logger.warn(`配额用量累加失败（不阻断）：${this.describe(error)}`);
    }
  }

  /**
   * 预占 1 次对话请求。
   *
   * 超限抛 429；未产生模型调用前失败时调用返回的 release 释放本次预占。
   *
   * @param userId 当前用户 id
   * @returns 释放函数；不限制时为 noop
   */
  async reserveRequest(userId: string): Promise<() => Promise<void>> {
    const limit = this.limits().requests;
    const unlimited = limit <= 0;
    const key = this.requestKey(userId);

    if (unlimited) return async () => {};

    try {
      const result = (await this.redis.eval(
        this.reserveScript,
        [key],
        ['1', String(limit), String(this.ttlSeconds())],
      )) as number;

      if (result < 0) {
        throw new AgentQuotaException(
          { dimension: 'requests', limit, used: limit },
          this.retryAfterSeconds(),
        );
      }
    } catch (error) {
      if (error instanceof AgentQuotaException) throw error;
      this.logger.warn(
        `配额请求计数不可用，fail-open 放行：${this.describe(error)}`,
      );
      return async () => {};
    }

    return async () => {
      try {
        await this.redis.incrBy(key, -1);
      } catch (error) {
        this.logger.warn(`配额预占回滚失败：${this.describe(error)}`);
      }
    };
  }

  private costKey(agentKey: string): string {
    return `agent:quota:cost:${agentKey}:${this.day()}`;
  }

  /** 自然日（服务器本地时区），`yyyy-MM-dd` */
  private day(): string {
    const now = new Date();
    const month = `${now.getMonth() + 1}`.padStart(2, '0');
    const date = `${now.getDate()}`.padStart(2, '0');
    return `${now.getFullYear()}-${month}-${date}`;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private limits(): QuotaLimits {
    return {
      requests: this.numberLimit('AGENT_DAILY_REQUESTS_PER_USER', 200),
      tokens: this.numberLimit('AGENT_DAILY_TOKENS_PER_USER', 200_000),
      cost: this.numberLimit('AGENT_DAILY_COST_PER_AGENT', 5),
    };
  }

  private numberLimit(envKey: string, fallback: number): number {
    const raw = this.config.get<string>(envKey);
    if (raw === undefined || raw === '') return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  /** 读取计数器当前数值，Redis 异常时返回 0（fail-open） */
  private async readNumber(key: string): Promise<number> {
    try {
      const raw = await this.redis.get(key);
      return raw === null ? 0 : Number(raw) || 0;
    } catch (error) {
      this.logger.warn(`配额读取失败，按 0 处理：${this.describe(error)}`);
      return 0;
    }
  }

  private requestKey(userId: string): string {
    return `agent:quota:req:${userId}:${this.day()}`;
  }

  /** Retry-After：到次日零点的剩余秒数（不含缓冲） */
  private retryAfterSeconds(): number {
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      0,
    );
    return Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / 1000));
  }

  private tokenKey(userId: string): string {
    return `agent:quota:tokens:${userId}:${this.day()}`;
  }

  /** TTL：到次日零点后再保留 2 小时，跨天自然重置 */
  private ttlSeconds(): number {
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      0,
    );
    return Math.ceil((midnight.getTime() - now.getTime()) / 1000) + 2 * 3600;
  }
}
