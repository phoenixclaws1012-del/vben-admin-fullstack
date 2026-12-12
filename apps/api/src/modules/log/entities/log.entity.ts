import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 操作日志。
 *
 * 记录系统管理模块中的写操作（新增、修改、删除、清空），
 * 用于审计“谁在什么时间对哪个模块做了什么”。
 */
@Entity('sys_log')
@Index('idx_sys_log_create_time', ['createTime'])
@Index('idx_sys_log_username', ['username'])
export class LogEntity {
  /** 操作动作：create 新增、update 修改、delete 删除、clear 清空 */
  @Column({ type: 'varchar', length: 16 })
  action!: string;

  /** 操作时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 耗时（毫秒） */
  @Column({ name: 'duration_ms', type: 'int', default: 0 })
  durationMs!: number;

  /** 错误信息，成功时为空 */
  @Column({
    name: 'error_message',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  errorMessage!: null | string;

  /** HTTP 状态码 */
  @Column({ name: 'http_status', type: 'int', default: 200 })
  httpStatus!: number;

  /** 日志主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 客户端 IP */
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: null | string;

  /** HTTP 方法 */
  @Column({ type: 'varchar', length: 16 })
  method!: string;

  /** 业务模块：user/role/menu/dept/dict/log/auth/profile */
  @Column({ type: 'varchar', length: 32 })
  module!: string;

  /** 操作人姓名 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  name!: null | string;

  /** 请求参数（已脱敏），GET 请求为空 */
  @Column({ type: 'jsonb', nullable: true })
  params!: null | Record<string, any>;

  /** 请求路径（不含查询串） */
  @Column({ type: 'varchar', length: 255 })
  path!: string;

  /** 状态：1 成功、0 失败 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 被操作对象 ID 列表，用于按用户等对象查询操作历史 */
  @Column({ name: 'target_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  targetIds!: string[];

  /** 操作人 ID */
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId!: null | string;

  /** 操作人账号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  username!: null | string;
}
