import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 为审计表主键补数据库侧默认值。
 *
 * `1796653000000-AgentAuditLog` 建表时 `"id" uuid PRIMARY KEY` 未声明默认值，
 * 实体虽标注 `@PrimaryGeneratedColumn('uuid')`，但服务层 `repo.create` 未显式带 id
 * 时插入会落到 `null value in column "id" ... violates not-null constraint`。
 * 这里在库层补 `gen_random_uuid()` 默认值；`gen_random_uuid()` 自 PostgreSQL 13
 * 起内置（更老版本需 `pgcrypto` 扩展）。
 *
 * 不改历史迁移，新库按顺序执行到本迁移即可得到默认值。
 */
export class AgentAuditLogIdDefault1796655000000 implements MigrationInterface {
  name = 'AgentAuditLogIdDefault1796655000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_agent_audit_log" ALTER COLUMN "id" DROP DEFAULT`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_agent_audit_log" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()`,
    );
  }
}
