import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 用户长期记忆。
 *
 * 只记慢变量：稳定事实、明确偏好、长期指令。一次性的查询条件、
 * 当轮数字与敏感信息都不写；低于 0.7 置信度不写。
 */
@Entity('sys_agent_user_memory')
@Index('IDX_agent_user_memory_status', ['userId', 'status', 'lastUsedAt'])
@Index('UQ_agent_user_memory_key', ['userId', 'key'], { unique: true })
export class AgentUserMemoryEntity {
  /** 置信度，numeric 按字符串返回，读取时转数字 */
  @Column({ default: 1, precision: 3, scale: 2, type: 'numeric' })
  confidence!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** inferred 时的依据消息 */
  @Column({ name: 'evidence_message_id', nullable: true, type: 'uuid' })
  evidenceMessageId!: null | string;

  /** 过期时间，默认保留 365 天 */
  @Column({ name: 'expires_at', nullable: true, type: 'timestamptz' })
  expiresAt!: Date | null;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 稳定英文 key，如 dept */
  @Column({ type: 'varchar', length: 64 })
  key!: string;

  /** fact / preference / instruction */
  @Column({ default: 'fact', type: 'varchar', length: 16 })
  kind!: string;

  /** 最近使用时间 */
  @Column({ name: 'last_used_at', nullable: true, type: 'timestamptz' })
  lastUsedAt!: Date | null;

  /** manual / inferred */
  @Column({ default: 'manual', type: 'varchar', length: 16 })
  source!: string;

  /** active / archived */
  @Column({ default: 'active', type: 'varchar', length: 16 })
  status!: string;

  /** 归属用户 */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  /** 结构化值，不存整句话 */
  @Column({ default: () => "'{}'::jsonb", type: 'jsonb' })
  value!: Record<string, unknown>;
}
