import type { JobStatus } from '@vben/contracts';

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 定时任务。
 *
 * 处理器必须在代码白名单内，cron 只支持 5 段式；支持失败重试，
 * 记录最近一次执行结果，完整历史落在 `sys_job_log`。
 */
@Entity('sys_job')
export class JobEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** cron 表达式 */
  @Column({ type: 'varchar', length: 64 })
  cron!: string;

  /** 处理器标识 */
  @Column({ type: 'varchar', length: 64 })
  @Index()
  handler!: string;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 最近执行信息 */
  @Column({
    name: 'last_message',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  lastMessage!: null | string;

  /** 最近执行时间 */
  @Column({ name: 'last_run_at', type: 'timestamptz', nullable: true })
  lastRunAt!: Date | null;

  /** 最近执行结果：1 成功、0 失败 */
  @Column({ name: 'last_status', type: 'int', nullable: true })
  lastStatus!: null | number;

  /** 任务名称 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 失败重试间隔（秒），仅 retryTimes 大于 0 时生效 */
  @Column({ name: 'retry_interval', type: 'int', default: 60 })
  retryInterval!: number;

  /** 失败重试次数，0 表示不重试 */
  @Column({ name: 'retry_times', type: 'int', default: 0 })
  retryTimes!: number;

  /** 状态：0 停用、1 启用 */
  @Column({ type: 'int', default: 0 })
  @Index()
  status!: JobStatus;

  /** 更新时间 */
  @UpdateDateColumn({ name: 'update_time', type: 'timestamptz' })
  updateTime!: Date;
}
