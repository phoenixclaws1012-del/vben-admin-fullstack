import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Agent 会话。
 *
 * 完整 state、摘要与摘要覆盖位置落在这里，是唯一事实来源；
 * Redis 只放热状态，丢了可以按 `id` 恢复。
 */
@Entity('sys_agent_session')
@Index('IDX_agent_session_user', ['userId', 'lastActiveAt'])
export class AgentSessionEntity {
  /** 命中的 Agent key */
  @Column({ name: 'agent_key', type: 'varchar', length: 64 })
  agentKey!: string;

  /** 会话启动时锁定的 Agent 版本 */
  @Column({ default: 1, name: 'agent_version', type: 'int' })
  agentVersion!: number;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 最近活跃时间 */
  @Column({ name: 'last_active_at', type: 'timestamptz' })
  lastActiveAt!: Date;

  /** 由哪条运行记录重放而来，普通会话为空 */
  @Column({ name: 'replay_of_run_id', nullable: true, type: 'uuid' })
  replayOfRunId!: null | string;

  /** 槽位与上一轮结论 */
  @Column({ default: () => "'{}'::jsonb", type: 'jsonb' })
  state!: Record<string, unknown>;

  /** 滚动摘要，覆盖式更新 */
  @Column({ nullable: true, type: 'text' })
  summary!: null | string;

  /** 摘要覆盖到哪条消息 */
  @Column({ name: 'summary_until_message_id', nullable: true, type: 'uuid' })
  summaryUntilMessageId!: null | string;

  /** 标题，取首轮问题截断 */
  @Column({ nullable: true, type: 'text' })
  title!: null | string;

  /** 归属用户 */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;
}
