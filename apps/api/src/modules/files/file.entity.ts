import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 系统文件记录。
 *
 * 对应表 `sys_file`。磁盘只存文件本体，元信息（原名、类型、大小、
 * 哈希、引用计数）统一在此表维护，便于治理与清理。
 */
@Entity('sys_file')
export class FileEntity {
  /** 业务类型，例如 avatar、notice、import、common */
  @Column({ name: 'biz_type', type: 'varchar', length: 32, default: 'common' })
  @Index()
  bizType!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 内容哈希（sha256），用于排查重复文件 */
  @Column({ type: 'varchar', length: 64 })
  @Index()
  hash!: string;

  /** 文件主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** MIME 类型 */
  @Column({ type: 'varchar', length: 128 })
  mime!: string;

  /** 原始文件名，下载时回填 */
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  /** 引用计数，大于 0 时禁止删除 */
  @Column({ name: 'ref_count', type: 'int', default: 0 })
  refCount!: number;

  /** 文件大小（字节） */
  @Column({
    transformer: {
      from: (value: number | string) =>
        typeof value === 'string' ? Number.parseFloat(value) : value,
      to: (value: number) => value,
    },
    type: 'bigint',
  })
  size!: number;

  /** 存储键，相对于上传根目录，例如 `2026/12/uuid.png` */
  @Column({ name: 'storage_key', type: 'varchar', length: 512 })
  @Index({ unique: true })
  storageKey!: string;

  /** 上传人 ID，系统任务上传时为空 */
  @Column({ name: 'uploader_id', nullable: true, type: 'uuid' })
  uploaderId!: null | string;

  /** 上传人名称，冗余存储避免关联查询 */
  @Column({
    name: 'uploader_name',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  uploaderName!: null | string;

  /** 对外访问地址，例如 `/uploads/2026/12/uuid.png` */
  @Column({ type: 'varchar', length: 512 })
  url!: string;
}
