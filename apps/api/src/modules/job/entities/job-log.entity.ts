import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 定时任务执行记录。
 *
 * 只追加，不随任务编辑变化；任务删除时一并删除，避免孤儿记录。
 */
@Entity('sys_job_log')
export class JobLogEntity {
  /** 第几次尝试，从 1 开始 */
  @Column({ type: 'int', default: 1 })
  attempt!: number;

  /** 执行时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  @Index()
  createTime!: Date;

  /** 耗时（毫秒） */
  @Column({ name: 'duration_ms', type: 'int', default: 0 })
  durationMs!: number;

  /** 处理器标识 */
  @Column({ type: 'varchar', length: 64 })
  handler!: string;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 任务 ID */
  @Column({ name: 'job_id', type: 'uuid' })
  @Index()
  jobId!: string;

  /** 任务名称快照 */
  @Column({ name: 'job_name', type: 'varchar', length: 64 })
  jobName!: string;

  /** 执行信息 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  message!: null | string;

  /** 结果：1 成功、0 失败 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 触发方式：cron / manual */
  @Column({ type: 'varchar', length: 16, default: 'cron' })
  trigger!: string;

  /** 执行实例，格式 host#pid */
  @Column({ name: 'worker_id', type: 'varchar', length: 128, nullable: true })
  workerId!: null | string;
}
