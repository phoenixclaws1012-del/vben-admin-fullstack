import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 知识库文档。
 *
 * 只看元信息与 ACL；正文切片在 `kb_chunk`。`knowledge_domains`
 * 不参与检索，文档可见性统一用 `acl_scope` + `owner_dept_id`。
 */
@Entity({ name: 'kb_document', synchronize: false })
@Index('idx_kb_document_status', ['status', 'deletedAt'])
export class KnowledgeDocumentEntity {
  /** ACL：all / role:xxx / dept:xxx，多个逗号分隔 */
  @Column({ name: 'acl_scope', default: 'all', type: 'varchar', length: 255 })
  aclScope!: string;

  /** 内容校验和，用于去重与版本判断 */
  @Column({ nullable: true, type: 'varchar', length: 64 })
  checksum!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 创建人，对齐 sys_user.id */
  @Column({ name: 'created_by', nullable: true, type: 'uuid' })
  createdBy!: null | string;

  /** 软删时间 */
  @Column({ name: 'deleted_at', nullable: true, type: 'timestamptz' })
  deletedAt!: Date | null;

  /** 关联的系统文件，用于引用计数保护 */
  @Column({ name: 'file_id', nullable: true, type: 'uuid' })
  fileId!: null | string;

  /** 主键，知识库内部自增 ID */
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id!: string;

  /** 归属部门，对齐 sys_user.dept_id */
  @Column({
    name: 'owner_dept_id',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  ownerDeptId!: null | string;

  /** 来源类型：upload / url / api */
  @Column({ name: 'source_type', type: 'varchar', length: 16 })
  sourceType!: string;

  /** 解析状态：pending / parsing / ready / failed */
  @Column({ default: 'pending', type: 'varchar', length: 16 })
  status!: string;

  /** 存储路径或对象键 */
  @Column({ name: 'storage_path', nullable: true, type: 'text' })
  storagePath!: null | string;

  /** 标题 */
  @Column({ type: 'text' })
  title!: string;

  /** 更新时间 */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  /** 文档版本，重建时递增 */
  @Column({ default: 1, type: 'int' })
  version!: number;
}
