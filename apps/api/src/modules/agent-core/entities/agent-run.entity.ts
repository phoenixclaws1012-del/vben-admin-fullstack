import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/**
 * 单次运行，主键就是 traceId。
 *
 * 一次请求一条，记录实际使用的模型、token、成本与降级标记；
 * 对外只暴露可读错误码，原始错误留在 span 里。
 */
@Entity('sys_agent_run')
@Index('IDX_agent_run_session', ['sessionId', 'createdAt'])
@Index('IDX_agent_run_agent', ['agentKey', 'createdAt'])
export class AgentRunEntity {
  /** Agent key */
  @Column({ name: 'agent_key', type: 'varchar', length: 64 })
  agentKey!: string;

  /** Agent 版本 */
  @Column({ default: 1, name: 'agent_version', type: 'int' })
  agentVersion!: number;

  /** 成本（元），按模型单价折算 */
  @Column({ default: 0, precision: 12, scale: 6, type: 'numeric' })
  cost!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 是否发生降级 */
  @Column({ default: false, type: 'boolean' })
  degraded!: boolean;

  /** 稳定错误码 */
  @Column({ name: 'error_code', nullable: true, type: 'varchar', length: 64 })
  errorCode!: null | string;

  /** 结束时间（成功/失败/停止都写）；历史行可空，导出时由 createdAt + latencyMs 推导 */
  @Column({ name: 'finished_at', nullable: true, type: 'timestamptz' })
  finishedAt!: Date | null;

  /** run ID，同时是 traceId */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  /** 输入 token */
  @Column({ default: 0, name: 'input_tokens', type: 'int' })
  inputTokens!: number;

  /** 端到端耗时（毫秒） */
  @Column({ name: 'latency_ms', nullable: true, type: 'int' })
  latencyMs!: null | number;

  /** 实际使用的模型 key */
  @Column({ nullable: true, type: 'varchar', length: 64 })
  model!: null | string;

  /** 输出 token */
  @Column({ default: 0, name: 'output_tokens', type: 'int' })
  outputTokens!: number;

  /** 所属会话 */
  @Column({ name: 'session_id', type: 'uuid' })
  sessionId!: string;

  /** running / succeeded / failed / stopped */
  @Column({ default: 'running', type: 'varchar', length: 16 })
  status!: string;

  /** 触发用户 */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;
}
