import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agent 操作审计日志表。
 *
 * 只记录配置与运维类操作的 before/after 字段 diff；聊天正文、prompt 全文
 * 与密钥不落库（脱敏在服务层完成）。写入 best-effort，不阻断业务主流程。
 */
export class AgentAuditLog1796653000000 implements MigrationInterface {
  name = 'AgentAuditLog1796653000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_agent_audit_actor"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_agent_audit_resource"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_agent_audit_created_at"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_audit_log"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_audit_log" (
        "id" uuid PRIMARY KEY,
        "actor_id" varchar(64),
        "actor_name" varchar(64),
        "action" varchar(64) NOT NULL,
        "resource_type" varchar(32) NOT NULL,
        "resource_id" varchar(64),
        "resource_key" varchar(64),
        "before" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "after" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "ip" varchar(64),
        "request_id" varchar(64),
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_audit_created_at"
      ON "sys_agent_audit_log" ("created_at" DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_audit_resource"
      ON "sys_agent_audit_log" ("resource_type", "resource_key")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_audit_actor"
      ON "sys_agent_audit_log" ("actor_id")
    `);
  }
}
