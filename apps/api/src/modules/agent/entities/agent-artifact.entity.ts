import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 大结果 artifact。
 *
 * 图表与引用直接放 `payload`；表格超过 100 行时落文件，
 * 表里只留 `storage_path` 与 `row_count`，前端分页拉取。
 */
@Entity('sys_agent_artifact')
@Index('IDX_agent_artifact_session', ['sessionId', 'createdAt'])
@Index('IDX_agent_artifact_expires', ['expiresAt'])
export class AgentArtifactEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 过期时间，默认 7 天 */
  @Column({ name: 'expires_at', nullable: true, type: 'timestamptz' })
  expiresAt!: Date | null;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 产生它的消息 */
  @Column({ name: 'message_id', nullable: true, type: 'uuid' })
  messageId!: null | string;

  /** 小结果直接带数据 */
  @Column({ nullable: true, type: 'jsonb' })
  payload!: null | Record<string, unknown>;

  /** 行数 */
  @Column({ name: 'row_count', nullable: true, type: 'int' })
  rowCount!: null | number;

  /** 所属会话 */
  @Column({ name: 'session_id', type: 'uuid' })
  sessionId!: string;

  /** 大结果的文件路径 */
  @Column({ name: 'storage_path', nullable: true, type: 'text' })
  storagePath!: null | string;

  /** chart / table / citation / file */
  @Column({ type: 'varchar', length: 16 })
  type!: string;
}
