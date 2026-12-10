import type { FindOptionsWhere } from 'typeorm';

import type {
  AgentRun,
  AgentRunStatus,
  AgentRunSummary,
  AgentSpan,
} from '@vben/contracts';

import type { AgentSpanType } from '../entities/agent-span.entity';

import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';

import { AgentRunEntity } from '../entities/agent-run.entity';
import { AgentSpanEntity } from '../entities/agent-span.entity';

/** 运行记录筛选条件；列表与汇总共用，空值表示不限制 */
export interface AgentRunFilter {
  /** 按 Agent key 精确筛选 */
  agentKey?: string;
  /** 结束时间（ISO 字符串，含，按 createdAt） */
  endTime?: string;
  /** 开始时间（ISO 字符串，含，按 createdAt） */
  startTime?: string;
  /** 按状态筛选 */
  status?: AgentRunStatus;
}

/** QueryBuilder 聚合原始行；Postgres numeric/bigint 可能以字符串返回 */
export interface RawRunSummary {
  avgLatencyMs?: null | number | string;
  failed?: number | string;
  inputTokens?: number | string;
  outputTokens?: number | string;
  running?: number | string;
  stopped?: number | string;
  succeeded?: number | string;
  total?: number | string;
  totalCost?: number | string;
}

/** 一次模型调用的用量 */
export interface TokenUsage {
  /** 命中缓存的输入 token */
  cachedInputTokens?: number;
  /** 输入 token */
  inputTokens: number;
  /** 输出 token */
  outputTokens: number;
}

/**
 * trace 服务。
 *
 * 一次请求一条 run（主键即 traceId），下面挂 route / agent / llm / tool
 * 四类 span；成本按模型单价折算，降级原因写进 span.payload。
 */
@Injectable()
export class AgentTraceService {
  constructor(
    @InjectRepository(AgentRunEntity)
    private readonly runs: Repository<AgentRunEntity>,
    @InjectRepository(AgentSpanEntity)
    private readonly spans: Repository<AgentSpanEntity>,
  ) {}

  /**
   * 取单条 run。
   *
   * @param runId run ID
   */
  async findRun(runId: string): Promise<AgentRunEntity | null> {
    return this.runs.findOne({ where: { id: runId } });
  }

  /**
   * 结束 run，写入状态、用量、成本与错误码。
   *
   * @param input 结束信息
   */
  async finishRun(input: {
    cost: number;
    degraded: boolean;
    errorCode?: null | string;
    latencyMs: number;
    model?: null | string;
    runId: string;
    status: AgentRunStatus;
    usage?: TokenUsage;
  }): Promise<void> {
    await this.runs.update(input.runId, {
      cost: input.cost.toFixed(6),
      degraded: input.degraded,
      errorCode: input.errorCode ?? null,
      latencyMs: input.latencyMs,
      model: input.model ?? null,
      inputTokens: input.usage?.inputTokens ?? 0,
      outputTokens: input.usage?.outputTokens ?? 0,
      status: input.status,
    });
  }

  /**
   * 按用户查运行记录。
   *
   * 不带筛选条件时与原逻辑一致：仅按 userId 过滤、createdAt DESC、分页默认 20。
   *
   * @param userId 用户 ID
   * @param page 页码
   * @param pageSize 每页条数
   * @param filter 可选筛选（agentKey / status / 时间区间）
   */
  async listRuns(
    userId: string,
    page: number,
    pageSize: number,
    filter: AgentRunFilter = {},
  ): Promise<{ items: AgentRun[]; total: number }> {
    const [rows, total] = await this.runs.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      where: this.buildWhere(userId, filter),
    });
    return { items: rows.map((row) => toRunDto(row)), total };
  }

  /**
   * 生成一个 span ID，供父子关系提前确定。
   */
  newSpanId(): string {
    return randomUUID();
  }

  /**
   * 记录模型调用 span。
   *
   * @param input 调用信息
   */
  async recordLlm(input: {
    degraded: boolean;
    endedAt: Date;
    model: string;
    parentId: string;
    runId: string;
    startedAt: Date;
    step: number;
    usage: TokenUsage;
  }): Promise<void> {
    await this.recordSpan({
      endedAt: input.endedAt,
      name: 'llm',
      parentId: input.parentId,
      payload: {
        cachedInputTokens: input.usage.cachedInputTokens ?? 0,
        degraded: input.degraded,
        inputTokens: input.usage.inputTokens,
        model: input.model,
        outputTokens: input.usage.outputTokens,
        step: input.step,
      },
      runId: input.runId,
      startedAt: input.startedAt,
      type: 'llm',
    });
  }

  /**
   * 记录一个已完成的 span。
   *
   * @param input 节点信息
   */
  async recordSpan(input: {
    endedAt: Date;
    name: string;
    parentId?: null | string;
    payload?: Record<string, unknown>;
    runId: string;
    startedAt: Date;
    type: AgentSpanType;
  }): Promise<string> {
    const id = randomUUID();
    await this.spans.insert({
      endedAt: input.endedAt,
      id,
      name: input.name,
      parentId: input.parentId ?? null,
      payload: (input.payload ?? {}) as never,
      runId: input.runId,
      startedAt: input.startedAt,
      type: input.type,
    });
    return id;
  }

  /**
   * 创建 run 记录。
   *
   * @param input 运行基础信息
   */
  async startRun(input: {
    agentKey: string;
    agentVersion: number;
    runId: string;
    sessionId: string;
    userId: string;
  }): Promise<void> {
    await this.runs.insert({
      agentKey: input.agentKey,
      agentVersion: input.agentVersion,
      id: input.runId,
      sessionId: input.sessionId,
      status: 'running',
      userId: input.userId,
    });
  }

  /**
   * 按当前筛选条件聚合运行记录汇总。
   *
   * 聚合在数据库侧完成（QueryBuilder 一次性 COUNT / SUM / AVG），
   * 不把命中记录取回内存；筛选条件与列表复用同一个 buildWhere，口径不漂移。
   *
   * 口径（前端悬浮说明与代码注释保持一致）：
   * - successRate = succeeded / (succeeded + failed)；running、stopped 不计入分母，
   *   分母为 0 时返回 null；
   * - avgLatencyMs 只统计 latencyMs 非空的记录（SQL AVG 自动忽略 NULL），无数据时返回 null；
   * - totalCost、inputTokens、outputTokens 为当前筛选范围内的求和。
   *
   * @param userId 用户 ID
   * @param filter 可选筛选（与列表同一组条件）
   */
  async summarizeRuns(
    userId: string,
    filter: AgentRunFilter = {},
  ): Promise<AgentRunSummary> {
    const where = this.buildWhere(userId, filter);

    const row = await this.runs
      .createQueryBuilder('run')
      .select('COUNT(*)', 'total')
      .addSelect(
        "COALESCE(SUM(CASE WHEN run.status = 'succeeded' THEN 1 ELSE 0 END), 0)",
        'succeeded',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN run.status = 'failed' THEN 1 ELSE 0 END), 0)",
        'failed',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN run.status = 'stopped' THEN 1 ELSE 0 END), 0)",
        'stopped',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN run.status = 'running' THEN 1 ELSE 0 END), 0)",
        'running',
      )
      .addSelect('COALESCE(SUM(run.cost), 0)', 'totalCost')
      .addSelect('COALESCE(SUM(run.inputTokens), 0)', 'inputTokens')
      .addSelect('COALESCE(SUM(run.outputTokens), 0)', 'outputTokens')
      .addSelect('AVG(run.latencyMs)', 'avgLatencyMs')
      .where(where)
      .getRawOne<RawRunSummary>();

    const toNumber = (value: null | number | string | undefined): number =>
      Number(value ?? 0);

    const succeeded = toNumber(row?.succeeded);
    const failed = toNumber(row?.failed);
    const stopped = toNumber(row?.stopped);
    const running = toNumber(row?.running);
    const avgRaw = row?.avgLatencyMs;

    const finished = succeeded + failed;
    const avgLatencyMs =
      avgRaw === null || avgRaw === undefined
        ? null
        : Math.round(Number(avgRaw));

    return {
      total: toNumber(row?.total),
      succeeded,
      failed,
      stopped,
      running,
      successRate: finished === 0 ? null : succeeded / finished,
      avgLatencyMs,
      totalCost: Number(toNumber(row?.totalCost).toFixed(6)),
      inputTokens: toNumber(row?.inputTokens),
      outputTokens: toNumber(row?.outputTokens),
    };
  }

  /**
   * 取一条 run 的 span 树。
   *
   * @param runId run ID
   */
  async tree(runId: string): Promise<AgentSpan[]> {
    const rows = await this.spans.find({
      order: { startedAt: 'ASC' },
      where: { runId },
    });
    const nodes = new Map<string, AgentSpan>();
    for (const row of rows) {
      nodes.set(row.id, {
        children: [],
        endedAt: row.endedAt ? row.endedAt.toISOString() : null,
        id: row.id,
        name: row.name,
        parentId: row.parentId,
        payload: row.payload,
        startedAt: row.startedAt.toISOString(),
        type: row.type,
      });
    }
    const roots: AgentSpan[] = [];
    for (const node of nodes.values()) {
      const parent = node.parentId ? nodes.get(node.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  /**
   * 组装 TypeORM 查询条件。
   *
   * 时间区间为闭区间（Between），按 createdAt 过滤；未传的条件不加入 where。
   */
  private buildWhere(
    userId: string,
    filter: AgentRunFilter,
  ): FindOptionsWhere<AgentRunEntity> {
    const where: FindOptionsWhere<AgentRunEntity> = { userId };

    if (filter.agentKey) where.agentKey = filter.agentKey;
    if (filter.status) where.status = filter.status;

    if (filter.startTime && filter.endTime) {
      where.createdAt = Between(
        new Date(filter.startTime),
        new Date(filter.endTime),
      );
    } else if (filter.startTime) {
      where.createdAt = MoreThanOrEqual(new Date(filter.startTime));
    } else if (filter.endTime) {
      where.createdAt = LessThanOrEqual(new Date(filter.endTime));
    }

    return where;
  }
}

/** 实体转契约 */
function toRunDto(row: AgentRunEntity): AgentRun {
  return {
    agentKey: row.agentKey,
    agentVersion: row.agentVersion,
    cost: Number(row.cost ?? 0),
    createTime: row.createdAt.toISOString(),
    degraded: row.degraded,
    errorCode: row.errorCode,
    id: row.id,
    inputTokens: row.inputTokens,
    latencyMs: row.latencyMs,
    model: row.model,
    outputTokens: row.outputTokens,
    sessionId: row.sessionId,
    status: row.status as AgentRunStatus,
  };
}
