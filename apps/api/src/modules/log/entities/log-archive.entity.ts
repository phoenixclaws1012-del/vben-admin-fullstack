import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * 操作日志归档。
 *
 * 超过保留期的操作日志先搬入本表再删除，避免审计数据直接丢失；
 * 归档数据按 `LOG_ARCHIVE_RETENTION_DAYS` 再保留一段时间后清理。
 */
@Entity('sys_log_archive')
@Index('idx_sys_log_archive_create_time', ['createTime'])
export class LogArchiveEntity {
  /** 操作动作：create 新增、update 修改、delete 删除、clear 清空、export 导出 */
  @Column({ type: 'varchar', length: 16 })
  action!: string;

  /** 归档时间 */
  @Column({ name: 'archived_at', type: 'timestamptz', default: () => 'now()' })
  archivedAt!: Date;

  /** 原日志创建时间 */
  @Column({ name: 'create_time', type: 'timestamptz' })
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

  /** 原日志主键 */
  @PrimaryColumn('uuid')
  id!: string;

  /** 客户端 IP */
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: null | string;

  /** HTTP 方法 */
  @Column({ type: 'varchar', length: 16 })
  method!: string;

  /** 业务模块 */
  @Column({ type: 'varchar', length: 32 })
  module!: string;

  /** 操作人姓名 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  name!: null | string;

  /** 请求参数（已脱敏） */
  @Column({ type: 'jsonb', nullable: true })
  params!: null | Record<string, any>;

  /** 请求路径（不含查询串） */
  @Column({ type: 'varchar', length: 255 })
  path!: string;

  /** 状态：1 成功、0 失败 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 被操作对象 ID 列表 */
  @Column({ name: 'target_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  targetIds!: string[];

  /** 操作人 ID */
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId!: null | string;

  /** 操作人账号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  username!: null | string;
}
