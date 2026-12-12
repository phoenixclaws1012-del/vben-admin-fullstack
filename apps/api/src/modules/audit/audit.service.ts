import type { AuditContext } from './audit-context';

import { createHash } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { firstString, parsePaging } from '../../common/query.util';
import { AUDIT_ACTION } from './audit-actions';
import { AgentAuditEntity } from './entities/audit.entity';

/** 审计记录输入 */
export interface AuditRecordInput {
  /** 动作枚举，命名 `agent.<resource>.<verb>` */
  action: string;
  /** 资源类型 */
  resourceType: string;
  /** 变更前快照（原始字段，服务层统一脱敏） */
  before?: null | Record<string, unknown>;
  /** 变更后快照（原始字段，服务层统一脱敏） */
  after?: null | Record<string, unknown>;
  /** 请求上下文 */
  context: AuditContext;
  /** 资源主键 */
  resourceId?: null | string;
  /** 业务稳定标识 */
  resourceKey?: null | string;
}

/** 审计列表筛选条件 */
export interface AuditListQuery {
  action?: string;
  actorId?: string;
  endTime?: string;
  page?: number;
  pageSize?: number;
  resourceKey?: string;
  resourceType?: string;
  startTime?: string;
}

/** 密钥类字段名（大小写不敏感匹配），永不入库 */
const SECRET_KEYS = new Set([
  'api_key',
  'api_key_cipher',
  'apikey',
  'apikeycipher',
]);

/** prompt 类字段名（大小写不敏感匹配），只存长度 + 摘要 */
const PROMPT_KEYS = new Set(['prompt', 'systemprompt']);

/** 单条快照最大嵌套深度 */
const MAX_DEPTH = 5;

/** 数组最多保留条数 */
const MAX_ARRAY_ITEMS = 50;

/** 超长字符串截断长度 */
const MAX_STRING_LENGTH = 500;

/**
 * 字段脱敏：密钥掩码；prompt 替换为长度 + sha256 摘要；
 * 对象 / 数组递归处理，超长字符串截断。
 *
 * @param key 当前字段名
 * @param value 原始值
 * @param depth 递归深度
 */
function sanitizeValue(key: string, value: unknown, depth: number): unknown {
  const lowerKey = key.toLowerCase();
  if (SECRET_KEYS.has(lowerKey)) return '****';

  if (PROMPT_KEYS.has(lowerKey)) {
    if (typeof value !== 'string' || value.length === 0) {
      return { digest: '', length: 0 };
    }
    const digest = createHash('sha256')
      .update(value)
      .digest('hex')
      .slice(0, 16);
    return { digest, length: value.length };
  }

  if (depth >= MAX_DEPTH) return '[deep]';

  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeValue(key, item, depth + 1));
  }

  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(
      value as Record<string, unknown>,
    )) {
      result[childKey] = sanitizeValue(childKey, childValue, depth + 1);
    }
    return result;
  }

  if (typeof value === 'string' && value.length > MAX_STRING_LENGTH) {
    return `${value.slice(0, MAX_STRING_LENGTH)}...`;
  }
  return value;
}

/**
 * 对前后快照做字段级 diff，只保留发生变化的字段。
 *
 * 无变化时两侧都返回 `{}`。
 */
function diffSnapshots(
  beforeRaw: null | Record<string, unknown> | undefined,
  afterRaw: null | Record<string, unknown> | undefined,
): {
  beforeDiff: Record<string, unknown>;
  afterDiff: Record<string, unknown>;
} {
  const before = sanitizeSnapshot(beforeRaw ?? {});
  const after = sanitizeSnapshot(afterRaw ?? {});
  const beforeDiff: Record<string, unknown> = {};
  const afterDiff: Record<string, unknown> = {};

  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    const oldValue = before[key];
    const newValue = after[key];
    if (JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
    beforeDiff[key] = oldValue ?? null;
    afterDiff[key] = newValue ?? null;
  }
  return { beforeDiff, afterDiff };
}

/** 快照整体脱敏 */
function sanitizeSnapshot(
  snapshot: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    result[key] = sanitizeValue(key, value, 0);
  }
  return result;
}

/**
 * Agent 操作审计服务。
 *
 * 写入 best-effort：失败只记 warn 日志，不抛出、不影响业务返回。
 */
@Injectable()
export class AgentAuditService {
  private readonly logger = new Logger(AgentAuditService.name);

  constructor(
    @InjectRepository(AgentAuditEntity)
    private readonly repo: Repository<AgentAuditEntity>,
  ) {}

  /**
   * 统计时间窗内各指标的对话取数次数。
   *
   * 只读聚合 `agent.metric.query`，按指标 key 分组；用于指标页运行概况。
   *
   * @param since 统计起点
   */
  async countMetricQueries(since: Date): Promise<Map<string, number>> {
    const rows = await this.repo
      .createQueryBuilder('audit')
      .select('audit.resource_key', 'key')
      .addSelect('COUNT(*)', 'count')
      .where('audit.action = :action', { action: AUDIT_ACTION.MetricQuery })
      .andWhere('audit.created_at >= :since', { since })
      .andWhere('audit.resource_key IS NOT NULL')
      .groupBy('audit.resource_key')
      .getRawMany<{ count: string; key: string }>();
    return new Map(
      rows
        .filter((row) => Boolean(row.key))
        .map((row) => [row.key, Number(row.count) || 0]),
    );
  }

  /**
   * 分页查询审计记录，按创建时间倒序。
   *
   * @param query 筛选条件与分页参数
   */
  async list(query: AuditListQuery) {
    const qb = this.repo.createQueryBuilder('audit');

    const resourceType = firstString(query.resourceType);
    if (resourceType)
      qb.andWhere('audit.resource_type = :resourceType', { resourceType });

    const resourceKey = firstString(query.resourceKey);
    if (resourceKey) {
      qb.andWhere('audit.resource_key ILIKE :resourceKey', {
        resourceKey: `%${resourceKey}%`,
      });
    }

    const actorId = firstString(query.actorId);
    if (actorId) qb.andWhere('audit.actor_id = :actorId', { actorId });

    const action = firstString(query.action);
    if (action) qb.andWhere('audit.action = :action', { action });

    const startTime = firstString(query.startTime);
    if (startTime) qb.andWhere('audit.created_at >= :startTime', { startTime });

    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('audit.created_at <= :endTime', { endTime });

    qb.orderBy('audit.created_at', 'DESC').addOrderBy('audit.id', 'ASC');

    const { page, pageSize } = parsePaging(query.page, query.pageSize, 20, 200);
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { items, total };
  }

  /**
   * 按天统计各指标取数次数。
   *
   * 日期按 Asia/Shanghai 切分，避免服务器 UTC 与用户本地日期错位。
   *
   * @param since 统计起点
   */
  async metricQueryDaily(
    since: Date,
  ): Promise<{ count: number; date: string; key: string }[]> {
    const rows = await this.repo
      .createQueryBuilder('audit')
      .select('audit.resource_key', 'key')
      .addSelect(
        `to_char(audit.created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')`,
        'date',
      )
      .addSelect('COUNT(*)', 'count')
      .where('audit.action = :action', { action: AUDIT_ACTION.MetricQuery })
      .andWhere('audit.created_at >= :since', { since })
      .andWhere('audit.resource_key IS NOT NULL')
      .groupBy('audit.resource_key')
      .addGroupBy(
        `to_char(audit.created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')`,
      )
      .getRawMany<{ count: string; date: string; key: string }>();
    return rows
      .filter((row) => Boolean(row.key && row.date))
      .map((row) => ({
        count: Number(row.count) || 0,
        date: row.date,
        key: row.key,
      }));
  }

  /**
   * 写入一条审计记录。
   *
   * 序列化 / 落库异常都被吞在内部，调用方不需要 try-catch。
   *
   * @param input 审计记录内容
   */
  async record(input: AuditRecordInput): Promise<void> {
    try {
      const { beforeDiff, afterDiff } = diffSnapshots(
        input.before,
        input.after,
      );
      const entity = this.repo.create({
        actorId: input.context.actorId,
        actorName: input.context.actorName,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        resourceKey: input.resourceKey ?? null,
        before: beforeDiff,
        after: afterDiff,
        ip: input.context.ip,
        requestId: input.context.requestId,
      });
      await this.repo.save(entity);
    } catch (error) {
      this.logger.warn(
        `写入 Agent 审计日志失败: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
