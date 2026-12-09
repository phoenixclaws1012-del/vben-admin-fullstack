import { createHash } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

import { parseUserAgent } from '../../common/user-agent.util';
import { RedisService } from '../../redis/redis.service';
import { SystemConfigService } from '../config/config.service';

/** Redis 中单个会话的键前缀 */
const SESSION_KEY = 'auth:session:';
/** 全部会话的排序索引，score 为登录时间毫秒 */
const SESSION_INDEX = 'auth:sessions';
/** 按最后活跃时间排序的索引，score 为 lastActiveAt 毫秒，供空闲巡检范围查询 */
const ACTIVE_INDEX = 'auth:sessions:active';
/** 用户到会话 ID 的集合前缀 */
const USER_KEY = 'auth:user:';
/** 会话 / refresh token 的保存时长，30 天 */
const SESSION_TTL = 60 * 60 * 24 * 30;
/** 最后活跃时间的最小写入间隔，避免每个请求都写 Redis */
const TOUCH_INTERVAL = 60_000;
/** 空闲超时配置的本地缓存时间 */
const IDLE_CACHE_TTL = 30_000;

/** 在线会话快照 */
export interface SessionRecord {
  /** 会话 ID，写入 JWT 的 sid */
  sid: string;
  /** 用户 ID */
  userId: string;
  /** 登录账号 */
  username: string;
  /** 姓名 */
  name: string;
  /** 部门 ID */
  deptId: string;
  /** 客户端 IP */
  ip: string;
  /** 原始 User-Agent */
  userAgent: string;
  /** 浏览器 */
  browser: string;
  /** 操作系统 */
  os: string;
  /** 登录时间（毫秒时间戳） */
  loginTime: number;
  /** 最后活跃时间（毫秒时间戳） */
  lastActiveAt: number;
  /** refresh token 的 SHA-256，避免明文落库 */
  refreshHash: string;
}

/** 创建会话的入参 */
export interface CreateSessionInput {
  deptId?: null | string;
  ip?: string;
  name?: string;
  refreshToken: string;
  userAgent?: string;
  userId: string;
  username: string;
}

/**
 * 登录会话服务。
 *
 * 用 Redis 维护「一会话一条记录」，支持在线列表、最后活跃时间与强制下线。
 * access token 只携带 sid，真实状态以 Redis 为准，因此强制下线能立即生效。
 */
@Injectable()
export class SessionService {
  /** refresh token 的保存时长，与应用其它部分保持一致 */
  get ttl() {
    return SESSION_TTL;
  }

  /** 空闲超时（毫秒）的本地缓存，0 表示不启用 */
  private idleCache: null | { at: number; value: number } = null;

  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly configs: SystemConfigService,
  ) {}

  /**
   * 是否允许多端同时在线。
   */
  async allowMultiDevice(): Promise<boolean> {
    return this.configs.getBoolean('security.session.allowMultiDevice', true);
  }

  /**
   * 创建会话。
   *
   * sid 由调用方生成并写入令牌，这里只负责落库。
   *
   * @param input 登录用户与客户端信息
   * @param sid 会话 ID
   */
  async create(input: CreateSessionInput, sid: string): Promise<string> {
    const now = Date.now();
    const device = parseUserAgent(input.userAgent ?? '');
    const record: SessionRecord = {
      browser: device.browser,
      deptId: input.deptId ?? '',
      ip: input.ip ?? 'unknown',
      lastActiveAt: now,
      loginTime: now,
      name: input.name ?? '',
      os: device.os,
      refreshHash: sha256(input.refreshToken),
      sid,
      userAgent: input.userAgent ?? '',
      userId: input.userId,
      username: input.username,
    };
    const key = `${SESSION_KEY}${sid}`;
    const multi = this.redis.raw.multi();
    multi.hset(key, toHash(record));
    multi.expire(key, SESSION_TTL);
    multi.zadd(SESSION_INDEX, now, sid);
    multi.zadd(ACTIVE_INDEX, now, sid);
    multi.sadd(`${USER_KEY}${record.userId}`, sid);
    multi.expire(`${USER_KEY}${record.userId}`, SESSION_TTL);
    await multi.exec();
    return sid;
  }

  /**
   * 找出空闲超时的会话 ID，按最后活跃时间从早到晚。
   *
   * 依赖 auth:sessions:active 的 score，开销与过期数量成正比，
   * 不再全量遍历会话；空闲超时为 0 时返回空数组。
   *
   * @param limit 单次最多返回的会话数
   */
  async findIdleExpired(limit = 500): Promise<string[]> {
    const idleMs = await this.idleTimeoutMs();
    if (idleMs <= 0) return [];
    return this.redis.raw.zrangebyscore(
      ACTIVE_INDEX,
      '-inf',
      Date.now() - idleMs,
      'LIMIT',
      0,
      limit,
    );
  }

  /**
   * 读取单个会话，不存在返回 null。
   *
   * @param sid 会话 ID
   */
  async get(sid?: null | string): Promise<null | SessionRecord> {
    if (!sid) return null;
    const hash = await this.redis.hgetall(`${SESSION_KEY}${sid}`);
    if (!hash || !hash.userId) return null;
    return fromHash(sid, hash);
  }

  /** 读取空闲超时配置（毫秒），0 表示不启用 */
  async idleTimeoutMs(): Promise<number> {
    const now = Date.now();
    if (this.idleCache && now - this.idleCache.at < IDLE_CACHE_TTL) {
      return this.idleCache.value;
    }
    let minutes = 0;
    try {
      minutes = await this.configs.getNumber('security.session.idleTimeout', 0);
    } catch (error) {
      this.logger.warn(`读取会话空闲超时失败：${(error as Error).message}`);
    }
    const value = Math.max(0, minutes) * 60_000;
    this.idleCache = { at: now, value };
    return value;
  }

  /**
   * 判断会话是否已超过空闲超时。
   *
   * @param session 会话快照
   */
  async isIdleExpired(session: SessionRecord): Promise<boolean> {
    const idleMs = await this.idleTimeoutMs();
    if (idleMs <= 0) return false;
    return Date.now() - session.lastActiveAt > idleMs;
  }

  /**
   * 校验收到的 refresh token 是否仍属于该会话。
   *
   * @param session 会话快照
   * @param refreshToken 原始 refresh token
   */
  isSameRefreshToken(session: SessionRecord, refreshToken: string): boolean {
    return session.refreshHash === sha256(refreshToken);
  }

  /**
   * 全量会话列表，按登录时间倒序。
   *
   * 会话规模远小于业务表，先拉取再在内存中过滤分页，避免维护复杂索引。
   * 取最近登录的一批而不是最早的一批，避免会话超量时新会话在列表里消失。
   *
   * @param limit 最多读取的会话数
   */
  async list(limit = 2000): Promise<SessionRecord[]> {
    const sids = await this.redis.raw.zrevrange(SESSION_INDEX, 0, limit - 1);
    if (sids.length === 0) return [];
    const sessions: SessionRecord[] = [];
    const stale: string[] = [];
    for (const sid of sids) {
      const session = await this.get(sid);
      if (!session) {
        // 会话已过期但索引残留，批量清理
        stale.push(sid);
        continue;
      }
      sessions.push(session);
    }
    if (stale.length > 0) {
      await this.redis.zrem(SESSION_INDEX, ...stale);
      await this.redis.zrem(ACTIVE_INDEX, ...stale);
    }
    return sessions.toSorted((a, b) => b.loginTime - a.loginTime);
  }

  /**
   * 强制下线单个会话。
   *
   * @param sid 会话 ID
   */
  async revoke(sid: string): Promise<void> {
    const session = await this.get(sid);
    const multi = this.redis.raw.multi();
    multi.del(`${SESSION_KEY}${sid}`);
    multi.zrem(SESSION_INDEX, sid);
    multi.zrem(ACTIVE_INDEX, sid);
    if (session?.userId) {
      multi.srem(`${USER_KEY}${session.userId}`, sid);
    }
    await multi.exec();
  }

  /**
   * 批量吊销会话，供空闲巡检一次性清理。
   *
   * 先用一条 pipeline 取回各会话的 userId，再一次性删除会话键并同步三处索引；
   * 会话键已被 TTL 回收的 sid 只清索引，不计入返回数量。
   *
   * @param sids 会话 ID 列表
   * @returns 实际删除的会话数
   */
  async revokeMany(sids: string[]): Promise<number> {
    if (sids.length === 0) return 0;
    const pipeline = this.redis.raw.pipeline();
    for (const sid of sids) {
      pipeline.hget(`${SESSION_KEY}${sid}`, 'userId');
    }
    const results = await pipeline.exec();
    const byUser = new Map<string, string[]>();
    let removed = 0;
    sids.forEach((sid, index) => {
      const userId = results?.[index]?.[1];
      if (typeof userId !== 'string' || !userId) return;
      removed += 1;
      const owned = byUser.get(userId) ?? [];
      owned.push(sid);
      byUser.set(userId, owned);
    });
    const multi = this.redis.raw.multi();
    multi.del(...sids.map((sid) => `${SESSION_KEY}${sid}`));
    multi.zrem(SESSION_INDEX, ...sids);
    multi.zrem(ACTIVE_INDEX, ...sids);
    for (const [userId, owned] of byUser) {
      multi.srem(`${USER_KEY}${userId}`, ...owned);
    }
    await multi.exec();
    return removed;
  }

  /**
   * 注销某个用户的全部会话。
   *
   * @param userId 用户 ID
   */
  async revokeUser(userId: string): Promise<void> {
    const sids = await this.redis.smembers(`${USER_KEY}${userId}`);
    if (sids.length > 0) {
      await this.redis.del(...sids.map((sid) => `${SESSION_KEY}${sid}`));
      await this.redis.zrem(SESSION_INDEX, ...sids);
      await this.redis.zrem(ACTIVE_INDEX, ...sids);
    }
    await this.redis.del(`${USER_KEY}${userId}`);
  }

  /**
   * 节流更新最后活跃时间。
   *
   * @param session 会话快照
   */
  async touch(session: SessionRecord): Promise<void> {
    const now = Date.now();
    if (now - session.lastActiveAt < TOUCH_INTERVAL) return;
    const multi = this.redis.raw.multi();
    multi.hset(`${SESSION_KEY}${session.sid}`, {
      lastActiveAt: String(now),
    });
    // 同步活跃索引，让巡检能按分值范围直接捞出过期会话
    multi.zadd(ACTIVE_INDEX, now, session.sid);
    await multi.exec();
  }
}

/** 会话快照转 Redis Hash，值统一为字符串 */
function toHash(record: SessionRecord): Record<string, string> {
  return {
    browser: record.browser,
    deptId: record.deptId,
    ip: record.ip,
    lastActiveAt: String(record.lastActiveAt),
    loginTime: String(record.loginTime),
    name: record.name,
    os: record.os,
    refreshHash: record.refreshHash,
    sid: record.sid,
    userAgent: record.userAgent,
    userId: record.userId,
    username: record.username,
  };
}

/** Redis Hash 转会话快照 */
function fromHash(sid: string, hash: Record<string, string>): SessionRecord {
  return {
    browser: hash.browser ?? '未知',
    deptId: hash.deptId ?? '',
    ip: hash.ip ?? 'unknown',
    lastActiveAt: Number(hash.lastActiveAt ?? 0),
    loginTime: Number(hash.loginTime ?? 0),
    name: hash.name ?? '',
    os: hash.os ?? '未知',
    refreshHash: hash.refreshHash ?? '',
    sid,
    userAgent: hash.userAgent ?? '',
    userId: hash.userId,
    username: hash.username ?? '',
  };
}

/** 计算 refresh token 的 SHA-256 */
function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
