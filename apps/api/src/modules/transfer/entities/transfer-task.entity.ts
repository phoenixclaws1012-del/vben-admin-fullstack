import type {
  TransferKind,
  TransferModule,
  TransferStatus,
} from '@vben/contracts';

import type { TransferTaskPayload } from '../transfer.types';

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 导入导出任务记录。
 *
 * 上传/导出请求先落一条 pending 任务，由后台 worker 调用原有
 * 解析与导出逻辑，完成后回写条数、状态和文件；任务记录保留，
 * 文件到期后清理。
 */
@Entity('sys_transfer_task')
export class TransferTaskEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  @Index()
  createTime!: Date;

  /** 错误文件内容（CSV），仅导入失败时生成，已剔除密码类字段 */
  @Column({ name: 'error_file', type: 'text', nullable: true })
  errorFile!: null | string;

  /**
   * 失败明细密文，仅导入失败时生成。
   *
   * 明文为 `{ header, rows }`，保留原始行数据（含初始密码）用于失败行
   * 重导，因此必须加密存储；预览接口只返回脱敏后的字段。
   */
  @Column({ name: 'error_payload', nullable: true, type: 'text' })
  errorPayload!: null | string;

  /** 过期时间，到期后清理结果文件与错误文件 */
  @Column({ name: 'expires_at', nullable: true, type: 'timestamptz' })
  @Index()
  expiresAt!: Date | null;

  /** 失败条数 */
  @Column({ default: 0, type: 'int' })
  failed!: number;

  /** 文件名 */
  @Column({ name: 'file_name', type: 'varchar', length: 255 })
  fileName!: string;

  /** 结果文件路径；导入任务处理完后清空，导出任务成功后可下载 */
  @Column({ name: 'file_path', nullable: true, type: 'varchar', length: 500 })
  filePath!: null | string;

  /** 完成时间 */
  @Column({ name: 'finished_at', nullable: true, type: 'timestamptz' })
  finishedAt!: Date | null;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 任务类型 */
  @Column({ length: 16, type: 'varchar' })
  @Index()
  kind!: TransferKind;

  /** 结果说明 */
  @Column({ length: 500, nullable: true, type: 'varchar' })
  message!: null | string;

  /** 业务模块 */
  @Column({ length: 32, type: 'varchar' })
  @Index()
  module!: TransferModule;

  /** 操作人 ID */
  @Column({
    name: 'operator_id',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  operatorId!: null | string;

  /** 操作人姓名 */
  @Column({
    name: 'operator_name',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  operatorName!: null | string;

  /** 任务载荷：操作人快照、导出筛选条件 */
  @Column({ nullable: true, type: 'jsonb' })
  payload!: null | TransferTaskPayload;

  /** 已重试次数 */
  @Column({ default: 0, name: 'retry_count', type: 'int' })
  retryCount!: number;

  /** 开始执行时间 */
  @Column({ name: 'started_at', nullable: true, type: 'timestamptz' })
  startedAt!: Date | null;

  /** 任务状态 */
  @Column({ length: 16, type: 'varchar' })
  @Index()
  status!: TransferStatus;

  /** 成功条数 */
  @Column({ default: 0, type: 'int' })
  success!: number;

  /** 总条数 */
  @Column({ default: 0, type: 'int' })
  total!: number;

  /** 执行实例 */
  @Column({ name: 'worker_id', nullable: true, type: 'varchar', length: 128 })
  workerId!: null | string;
}
