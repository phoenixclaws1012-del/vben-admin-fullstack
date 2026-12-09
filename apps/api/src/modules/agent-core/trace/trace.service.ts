import type { AgentRun, AgentRunStatus, AgentSpan } from '@vben/contracts';

import type { AgentSpanType } from '../entities/agent-span.entity';

import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentRunEntity } from '../entities/agent-run.entity';
import { AgentSpanEntity } from '../entities/agent-span.entity';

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
   * @param userId 用户 ID
   * @param page 页码
   * @param pageSize 每页条数
   */
  async listRuns(
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<{ items: AgentRun[]; total: number }> {
    const [rows, total] = await this.runs.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      where: { userId },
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
