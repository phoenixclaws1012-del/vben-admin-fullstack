import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P2.1 知识库基础表。
 *
 * 只建表、扩展与索引；不写入演示数据，也不改菜单。ACL 统一用
 * `acl_scope` + `owner_dept_id`，不引入 domain_key。
 */
export class KnowledgeBase1796646000000 implements MigrationInterface {
  name = 'KnowledgeBase1796646000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_ingest_task"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_chunk"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_document"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "vector"`);
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_document" (
        "id" bigserial PRIMARY KEY,
        "title" text NOT NULL,
        "source_type" varchar(16) NOT NULL,
        "storage_path" text,
        "version" int NOT NULL DEFAULT 1,
        "status" varchar(16) NOT NULL DEFAULT 'pending',
        "acl_scope" varchar(255) NOT NULL DEFAULT 'all',
        "owner_dept_id" varchar(64),
        "checksum" varchar(64),
        "created_by" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_document_status"
      ON "kb_document" ("status", "deleted_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_document_owner"
      ON "kb_document" ("owner_dept_id", "created_by")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_chunk" (
        "id" bigserial PRIMARY KEY,
        "document_id" bigint NOT NULL REFERENCES "kb_document" ("id") ON DELETE CASCADE,
        "seq" int NOT NULL,
        "heading_path" text,
        "content" text NOT NULL,
        "token_count" int NOT NULL,
        "page_from" int,
        "page_to" int,
        "embedding" vector(1024) NOT NULL,
        CONSTRAINT "UQ_kb_chunk_document_seq" UNIQUE ("document_id", "seq")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_chunk_document"
      ON "kb_chunk" ("document_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_chunk_embedding"
      ON "kb_chunk" USING hnsw ("embedding" vector_cosine_ops)
      WITH (m = 16, ef_construction = 64)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_chunk_content_trgm"
      ON "kb_chunk" USING gin ("content" gin_trgm_ops)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_ingest_task" (
        "id" bigserial PRIMARY KEY,
        "document_id" bigint NOT NULL REFERENCES "kb_document" ("id") ON DELETE CASCADE,
        "stage" varchar(16) NOT NULL,
        "retry_count" int NOT NULL DEFAULT 0,
        "error" text,
        "started_at" timestamptz,
        "finished_at" timestamptz
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_ingest_task_document"
      ON "kb_ingest_task" ("document_id", "stage")
    `);
  }
}
