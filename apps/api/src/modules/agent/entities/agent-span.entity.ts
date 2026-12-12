import type { AgentSpanStatus } from '@vben/contracts';

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/** 链路节点类型，固定四类，不做自造顶层 span */
export type AgentSpanType = 'agent' | 'llm' | 'route' | 'tool';

/**
 * 链路节点。
 *
 * 命名固定：`route`、`agent:{key}`、`llm`、`tool:{name}`，
 * 表里存原始 type 与 name，OTel 映射留到 P3 再做。
 */
@Entity('sys_agent_span')
@Index('IDX_agent_span_run', ['runId', 'startedAt'])
@Index('IDX_agent_span_run_status', ['runId', 'status'])
export class AgentSpanEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 结束时间 */
  @Column({ name: 'ended_at', nullable: true, type: 'timestamptz' })
  endedAt!: Date | null;

  /** 主键 */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  /** 固定命名 */
  @Column({ type: 'varchar', length: 128 })
  name!: string;

  /** 上级节点 */
  @Column({ name: 'parent_id', nullable: true, type: 'uuid' })
  parentId!: null | string;

  /** 用量、模型、行数、降级原因等 */
  @Column({ default: () => "'{}'::jsonb", type: 'jsonb' })
  payload!: Record<string, unknown>;

  /** 所属 run */
  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** 开始时间 */
  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt!: Date;

  /** running / succeeded / failed / stopped，默认 succeeded */
  @Column({ default: 'succeeded', type: 'varchar', length: 16 })
  status!: AgentSpanStatus;

  /** route / agent / llm / tool */
  @Column({ type: 'varchar', length: 16 })
  type!: AgentSpanType;
}
