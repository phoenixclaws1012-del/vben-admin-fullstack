import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Agent 消息。
 *
 * `parts` 直接按 AI SDK 的 UIMessage.parts 结构存，前端拿到就能回放；
 * 工具结果落库前先句柄化，只保留摘要与 artifact 引用。
 */
@Entity('sys_agent_message')
@Index('IDX_agent_message_session', ['sessionId', 'createdAt'])
@Index('IDX_agent_message_run', ['runId', 'createdAt'])
export class AgentMessageEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 主键，同时是 UIMessage.id */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 输入 token */
  @Column({ name: 'input_tokens', nullable: true, type: 'int' })
  inputTokens!: null | number;

  /** 实际使用的模型 key */
  @Column({ nullable: true, type: 'varchar', length: 64 })
  model!: null | string;

  /** 输出 token */
  @Column({ name: 'output_tokens', nullable: true, type: 'int' })
  outputTokens!: null | number;

  /** UIMessage.parts */
  @Column({ default: () => "'[]'::jsonb", type: 'jsonb' })
  parts!: Record<string, unknown>[];

  /** 角色 */
  @Column({ type: 'varchar', length: 16 })
  role!: 'assistant' | 'system' | 'user';

  /** 所属 run；历史消息可空，新消息用于反馈定位 */
  @Column({ name: 'run_id', nullable: true, type: 'uuid' })
  runId!: null | string;

  /** 所属会话 */
  @Column({ name: 'session_id', type: 'uuid' })
  sessionId!: string;
}
