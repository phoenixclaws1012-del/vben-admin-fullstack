import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 一次运行的用户反馈。
 *
 * 一行对应一条 run（唯一约束），保存问答快照，避免后续消息变化后
 * 运营侧看不到当时的上下文；`status` 用于「待处理 → 已处理 / 已忽略」
 * 的轻量闭环，不覆盖用户原始评分。
 */
@Entity('sys_agent_feedback')
@Index('IDX_agent_feedback_agent', ['agentKey', 'createdAt'])
@Index('IDX_agent_feedback_rating', ['rating', 'createdAt'])
@Index('IDX_agent_feedback_status', ['status', 'createdAt'])
export class AgentFeedbackEntity {
  /** Agent key */
  @Column({ name: 'agent_key', type: 'varchar', length: 64 })
  agentKey!: string;

  /** Agent 版本 */
  @Column({ default: 1, name: 'agent_version', type: 'int' })
  agentVersion!: number;

  /** 回答快照；失败或无回答时为空 */
  @Column({ nullable: true, type: 'text' })
  answer!: null | string;

  /** 用户备注 */
  @Column({ nullable: true, type: 'text' })
  comment!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 用户所属部门快照，供数据范围过滤 */
  @Column({ name: 'dept_id', nullable: true, type: 'uuid' })
  deptId!: null | string;

  /** 处理时间；重新打开时清空 */
  @Column({ name: 'handled_at', nullable: true, type: 'timestamptz' })
  handledAt!: Date | null;

  /** 处理人 ID */
  @Column({ name: 'handled_by', nullable: true, type: 'uuid' })
  handledBy!: null | string;

  /** 处理人姓名快照 */
  @Column({
    name: 'handled_by_name',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  handledByName!: null | string;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 问题快照，取自本轮 route span 或会话消息 */
  @Column({ type: 'text' })
  question!: string;

  /** 评分：up / down */
  @Column({ type: 'varchar', length: 8 })
  rating!: 'down' | 'up';

  /** 负反馈原因：wrong_answer / wrong_tool / missing_data / bad_citation / too_slow / other */
  @Column({ name: 'reason_code', nullable: true, type: 'varchar', length: 32 })
  reasonCode!: null | string;

  /** 所属 run，同时是 traceId */
  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** 所属会话 */
  @Column({ name: 'session_id', type: 'uuid' })
  sessionId!: string;

  /** open / resolved / dismissed */
  @Column({ default: 'open', type: 'varchar', length: 16 })
  status!: 'dismissed' | 'open' | 'resolved';

  /** 更新时间 */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  /** 提交用户 */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  /** 提交用户姓名快照 */
  @Column({ name: 'user_name', nullable: true, type: 'varchar', length: 64 })
  userName!: null | string;
}
