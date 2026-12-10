import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 知识库文档关联系统文件。
 *
 * `storage_path` 只保存对象键；`file_id` 用于绑定 `sys_file` 的引用计数，
 * 避免知识库文件被临时文件清理任务误删。
 */
export class KnowledgeDocumentFile1796647000000 implements MigrationInterface {
  name = 'KnowledgeDocumentFile1796647000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "kb_document" DROP COLUMN IF EXISTS "file_id"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "kb_document"
       ADD COLUMN IF NOT EXISTS "file_id" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_kb_document_file"
       ON "kb_document" ("file_id")`,
    );
  }
}
