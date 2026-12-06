import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 操作日志增加被操作对象 ID，用于用户操作历史等按对象查询的场景。
 *
 * 使用 jsonb 数组而不是单个 UUID：批量启用/禁用/删除一次会影响多个用户。
 */
export class AddLogTargetIds1796554900000 implements MigrationInterface {
  name = 'AddLogTargetIds1796554900000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_sys_log_target_ids"`);
    await queryRunner.query(
      `ALTER TABLE "sys_log" DROP COLUMN IF EXISTS "target_ids"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_log" ADD COLUMN IF NOT EXISTS "target_ids" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_log_target_ids" ON "sys_log" USING GIN ("target_ids")`,
    );
  }
}
