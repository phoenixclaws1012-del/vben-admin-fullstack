import type {
  TransferKind,
  TransferModule,
  TransferStatus,
} from '@vben/contracts';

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
 * 现有用户、日志、字典的导入导出接口执行完后写一条记录，
 * 只做审计与结果展示，不改变原有文件处理逻辑。
 */
@Entity('sys_transfer_task')
export class TransferTaskEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  @Index()
  createTime!: Date;

  /** 错误文件内容（CSV），仅导入失败时生成 */
  @Column({ name: 'error_file', type: 'text', nullable: true })
  errorFile!: null | string;

  /** 失败条数 */
  @Column({ default: 0, type: 'int' })
  failed!: number;

  /** 文件名 */
  @Column({ name: 'file_name', type: 'varchar', length: 255 })
  fileName!: string;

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
}
