import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

/**
 * 知识库切片。
 *
 * `embedding` 是 pgvector 列，TypeORM 不映射，避免把 vector(1024)
 * 当成未知类型；检索和摄取都走原生 SQL。
 */
@Entity({ name: 'kb_chunk', synchronize: false })
@Index('idx_kb_chunk_document', ['documentId'])
@Unique('UQ_kb_chunk_document_seq', ['documentId', 'seq'])
export class KnowledgeChunkEntity {
  /** 切片正文 */
  @Column({ type: 'text' })
  content!: string;

  /** 所属文档 */
  @Column({ name: 'document_id', type: 'bigint' })
  documentId!: string;

  // embedding 为 pgvector 列，实体不映射，避免 TypeORM 把 vector(1024) 当成未知类型；
  // 读写都走原生 SQL。

  /** 章节路径，例如 `2.1 新增用户` */
  @Column({ name: 'heading_path', nullable: true, type: 'text' })
  headingPath!: null | string;

  /** 主键 */
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id!: string;

  /** 原文页码起点 */
  @Column({ name: 'page_from', nullable: true, type: 'int' })
  pageFrom!: null | number;

  /** 原文页码终点 */
  @Column({ name: 'page_to', nullable: true, type: 'int' })
  pageTo!: null | number;

  /** 文档内顺序，从 1 开始 */
  @Column({ type: 'int' })
  seq!: number;

  /** 估算 token 数 */
  @Column({ name: 'token_count', type: 'int' })
  tokenCount!: number;
}
