import type { Response } from 'express';
import type { FindOptionsWhere, SelectQueryBuilder } from 'typeorm';

import type {
  AgentRun,
  AgentRunStatus,
  AgentRunSummary,
  AgentSpan,
  AgentSpanStatus,
} from '@vben/contracts';

import type { AgentSpanType } from '../entities/agent-span.entity';

import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';

import { AgentRunEntity } from '../entities/agent-run.entity';
import { AgentSpanEntity } from '../entities/agent-span.entity';
import {
  CRLF,
  CSV_BOM,
  CSV_COLUMNS,
  toRunExportCsvLine,
} from './run-export.util';

/** 运行记录筛选条件；列表与汇总共用，空值表示不限制 */
export interface AgentRunFilter {
  /** 按 Agent key 精确筛选 */
  agentKey?: string;
  /** 结束时间（ISO 字符串，含，按 createdAt） */
  endTime?: string;
  /** 只返回含失败 span 的 run */
  failedSpanOnly?: boolean;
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
      finishedAt: new Date(),
      latencyMs: input.latencyMs,
      model: input.model ?? null,
      inputTokens: input.usage?.inputTokens ?? 0,
      outputTokens: input.usage?.outputTokens ?? 0,
      status: input.status,
    });
    // run 被写成 stopped 的同一路径收敛在途 span，保证 run 与 span 终态一致
    if (input.status === 'stopped') {
      await this.stopRunningSpans(input.runId);
    }
  }

  /**
   * 按用户查运行记录。
   *
   * 不带筛选条件时与原逻辑一致：仅按 userId 过滤、createdAt DESC、分页默认 20。
   * 失败 span 计数走一次 groupBy 聚合，避免 N+1；筛选条件与汇总共用 applyFilter。
   *
   * @param userId 用户 ID
   * @param page 页码
   * @param pageSize 每页条数
   * @param filter 可选筛选（agentKey / status / 时间区间 / failedSpanOnly）
   */
  async listRuns(
    userId: string,
    page: number,
    pageSize: number,
    filter: AgentRunFilter = {},
  ): Promise<{ items: AgentRun[]; total: number }> {
    const qb = this.runs.createQueryBuilder('run');
    this.applyFilter(qb, userId, filter);
    const total = await qb.getCount();
    const rows = await qb
      .orderBy('run.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getMany();
    const counts = await this.failedSpanCounts(rows.map((row) => row.id));
    return {
      items: rows.map((row) => toRunDto(row, counts.get(row.id) ?? 0)),
      total,
    };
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
    status?: AgentSpanStatus;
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
      status: input.status ?? 'succeeded',
      type: input.type,
    });
    return id;
  }

  /**
   * 取某条 run 的 route span 里记录的原始问题。
   *
   * chat 流程把用户原话写在 route span 的 `payload.question`；
   * 重放时优先用它，取不到由调用方回退到会话消息。
   *
   * @param runId run ID
   */
  async routeQuestion(runId: string): Promise<null | string> {
    const span = await this.spans.findOne({
      order: { startedAt: 'ASC' },
      where: { runId, name: 'route' },
    });
    const question = (span?.payload ?? {}).question;
    return typeof question === 'string' && question.trim()
      ? question.trim()
      : null;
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
   * 把某条 run 下仍为 running 的 span 置为 stopped，并补结束时间。
   *
   * 安全网性质：当前 `recordSpan` 都是执行完才插入，正常链路没有中途落库的
   * running span；这里覆盖回填的历史在途行，以及未来若引入中途落库的情形。
   * 与 run 写成 stopped 在同一路径调用，避免 run 已终态而 span 悬挂。
   *
   * @param runId run ID
   */
  async stopRunningSpans(runId: string): Promise<void> {
    await this.spans.update(
      { runId, status: 'running' },
      { endedAt: new Date(), status: 'stopped' },
    );
  }

  /**
   * 全量导出匹配的运行记录为 CSV：分批（每批 1000）取数并直接写响应流，
   * 不分页、不一次性取回全部记录；筛选口径与列表/汇总一致。
   *
   * @param userId 用户 ID
   * @param filter 可选筛选
   * @param response Express 响应
   */
  async streamExportRuns(
    userId: string,
    filter: AgentRunFilter,
    response: Response,
  ): Promise<void> {
    const BATCH_SIZE = 1000;
    const qb = this.runs.createQueryBuilder('run');
    this.applyFilter(qb, userId, filter);
    response.write(CSV_BOM + CSV_COLUMNS.join(',') + CRLF);

    let offset = 0;
    for (;;) {
      const rows = await qb
        .orderBy('run.createdAt', 'DESC')
        .skip(offset)
        .take(BATCH_SIZE)
        .getMany();
      if (rows.length === 0) break;
      for (const row of rows) response.write(toRunExportCsvLine(row));
      if (rows.length < BATCH_SIZE) break;
      offset += BATCH_SIZE;
    }
    response.end();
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
    const qb = this.runs.createQueryBuilder('run');
    this.applyFilter(qb, userId, filter);

    const row = await qb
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
        status: row.status,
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
   * 把筛选条件应用到 QueryBuilder：基础等值/时间条件走 buildWhere，
   * failedSpanOnly 追加 EXISTS 子查询。列表、汇总、导出三处复用同一口径。
   */
  private applyFilter(
    qb: SelectQueryBuilder<AgentRunEntity>,
    userId: string,
    filter: AgentRunFilter,
  ): void {
    qb.where(this.buildWhere(userId, filter));
    if (filter.failedSpanOnly) {
      qb.andWhere((sub) =>
        sub
          .select('1')
          .from(AgentSpanEntity, 'failedSpan')
          .where('failedSpan.runId = run.id')
          .andWhere("failedSpan.status = 'failed'"),
      );
    }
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

  /**
   * 批量统计给定 run 下 status='failed' 的 span 数。
   *
   * @param runIds 当前页 run ID
   */
  private async failedSpanCounts(
    runIds: string[],
  ): Promise<Map<string, number>> {
    if (runIds.length === 0) return new Map();
    const rows = await this.spans
      .createQueryBuilder('span')
      .select('span.runId', 'runId')
      .addSelect('COUNT(*)', 'cnt')
      .where('span.runId IN (:...runIds)', { runIds })
      .andWhere("span.status = 'failed'")
      .groupBy('span.runId')
      .getRawMany<{ cnt: string; runId: string }>();
    return new Map(rows.map((row) => [row.runId, Number(row.cnt)]));
  }
}

/** 实体转契约 */
function toRunDto(row: AgentRunEntity, failedSpanCount = 0): AgentRun {
  return {
    agentKey: row.agentKey,
    agentVersion: row.agentVersion,
    cost: Number(row.cost ?? 0),
    createTime: row.createdAt.toISOString(),
    degraded: row.degraded,
    errorCode: row.errorCode,
    failedSpanCount,
    id: row.id,
    inputTokens: row.inputTokens,
    latencyMs: row.latencyMs,
    model: row.model,
    outputTokens: row.outputTokens,
    sessionId: row.sessionId,
    status: row.status as AgentRunStatus,
  };
}
