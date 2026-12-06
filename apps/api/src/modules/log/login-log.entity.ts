import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 登录日志。
 *
 * 与操作日志分开存储：登录发生在鉴权之前，失败记录没有操作人上下文，
 * 且登录日志需要单独记录 IP、浏览器、系统和失败原因。
 */
@Entity('sys_login_log')
@Index('idx_sys_login_log_time', ['loginTime'])
@Index('idx_sys_login_log_username', ['username'])
export class LoginLogEntity {
  /** 浏览器与版本，例如 Chrome 120 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  browser!: null | string;

  /** 日志主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 客户端 IP */
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: null | string;

  /** 登录时间 */
  @CreateDateColumn({ name: 'login_time', type: 'timestamptz' })
  loginTime!: Date;

  /** 结果说明，成功为“登录成功”，失败为具体原因 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  message!: null | string;

  /** 用户姓名，成功登录时回填 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  name!: null | string;

  /** 操作系统，例如 macOS / Windows 10 / Linux */
  @Column({ type: 'varchar', length: 64, nullable: true })
  os!: null | string;

  /** 状态：1 成功、0 失败 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 原始 User-Agent，便于排查未知客户端 */
  @Column({ name: 'user_agent', type: 'varchar', length: 500, nullable: true })
  userAgent!: null | string;

  /** 用户 ID，账号不存在时为空 */
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId!: null | string;

  /** 登录账号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  username!: null | string;
}
