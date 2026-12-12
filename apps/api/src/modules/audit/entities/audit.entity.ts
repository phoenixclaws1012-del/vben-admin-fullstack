import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Agent 操作审计日志。
 *
 * `before` / `after` 只存字段级 diff；prompt 只存长度 + 摘要，密钥掩码，
 * 脱敏规则见 `audit.service.ts`。写入 best-effort，失败不阻断业务。
 */
@Entity('sys_agent_audit_log')
@Index('IDX_agent_audit_created_at', ['createdAt'])
@Index('IDX_agent_audit_resource', ['resourceType', 'resourceKey'])
@Index('IDX_agent_audit_actor', ['actorId'])
export class AgentAuditEntity {
  /** 动作枚举，命名 `agent.<resource>.<verb>` */
  @Column({ type: 'varchar', length: 64 })
  action!: string;

  /** 操作人用户 ID；系统触发或匿名时为空 */
  @Column({ name: 'actor_id', nullable: true, type: 'varchar', length: 64 })
  actorId!: null | string;

  /** 操作人昵称 / 用户名冗余快照 */
  @Column({ name: 'actor_name', nullable: true, type: 'varchar', length: 64 })
  actorName!: null | string;

  /** 变更后快照的字段级 diff */
  @Column({ default: () => "'{}'::jsonb", type: 'jsonb' })
  after!: Record<string, unknown>;

  /** 变更前快照的字段级 diff */
  @Column({ default: () => "'{}'::jsonb", type: 'jsonb' })
  before!: Record<string, unknown>;

  /** 操作时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 请求来源 IP */
  @Column({ nullable: true, type: 'varchar', length: 64 })
  ip!: null | string;

  /** 请求追踪 ID（x-request-id） */
  @Column({ name: 'request_id', nullable: true, type: 'varchar', length: 64 })
  requestId!: null | string;

  /** 资源主键 */
  @Column({ name: 'resource_id', nullable: true, type: 'varchar', length: 64 })
  resourceId!: null | string;

  /** 业务稳定标识（Agent key、模型 key 等） */
  @Column({ name: 'resource_key', nullable: true, type: 'varchar', length: 64 })
  resourceKey!: null | string;

  /** 资源类型 */
  @Column({ name: 'resource_type', type: 'varchar', length: 32 })
  resourceType!: string;
}
