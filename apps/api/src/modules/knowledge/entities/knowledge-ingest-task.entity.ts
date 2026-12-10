import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 知识库摄取任务。
 *
 * 只记录阶段与失败原因，原始文件内容不写这里；失败原因只存
 * 安全码/可读文案，不落堆栈。
 */
@Entity({ name: 'kb_ingest_task', synchronize: false })
export class KnowledgeIngestTaskEntity {
  /** 所属文档 */
  @Column({ name: 'document_id', type: 'bigint' })
  documentId!: string;

  /** 失败原因，仅安全文案 */
  @Column({ nullable: true, type: 'text' })
  error!: null | string;

  /** 完成时间 */
  @Column({ name: 'finished_at', nullable: true, type: 'timestamptz' })
  finishedAt!: Date | null;

  /** 主键 */
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id!: string;

  /** 重试次数 */
  @Column({ default: 0, name: 'retry_count', type: 'int' })
  retryCount!: number;

  /** 阶段：parse / chunk / embed / index */
  @Column({ type: 'varchar', length: 16 })
  stage!: string;

  /** 开始时间 */
  @Column({ name: 'started_at', nullable: true, type: 'timestamptz' })
  startedAt!: Date | null;
}
