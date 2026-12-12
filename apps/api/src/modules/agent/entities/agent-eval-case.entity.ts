import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 评测用例。
 *
 * golden set 的库内副本，用于发布前回归；文件版在
 * `modules/agents/statistics/eval/statistics.golden.jsonl`，两者同源。
 */
@Entity('sys_agent_eval_case')
@Index('IDX_agent_eval_case_agent', ['agentKey', 'enabled'])
export class AgentEvalCaseEntity {
  /** Agent key */
  @Column({ name: 'agent_key', type: 'varchar', length: 64 })
  agentKey!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 是否启用 */
  @Column({ default: true, type: 'boolean' })
  enabled!: boolean;

  /** 期望命中的指标 */
  @Column({
    default: () => "'[]'::jsonb",
    name: 'expected_metrics',
    type: 'jsonb',
  })
  expectedMetrics!: string[];

  /** 期望数值与维度 */
  @Column({
    default: () => "'[]'::jsonb",
    name: 'expected_values',
    type: 'jsonb',
  })
  expectedValues!: Record<string, unknown>[];

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 问题 */
  @Column({ type: 'text' })
  input!: string;

  /** 标签 */
  @Column({ default: () => "'[]'::jsonb", type: 'jsonb' })
  tags!: string[];
}
