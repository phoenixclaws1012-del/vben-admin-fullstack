import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 工具配置生命周期：版本、负责人、风险等级、弃用标记与不可变快照。
 *
 * 工具实现仍然是代码资产，后台只管理可运营的元数据；每次修改追加一条
 * revision，当前表保留最新配置供运行时读取，回滚就是复制历史快照。
 */
export class ToolLifecycle1796658000000 implements MigrationInterface {
  name = 'ToolLifecycle1796658000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_tool_revision"`);
    await queryRunner.query(`
      ALTER TABLE "sys_agent_tool"
        DROP COLUMN IF EXISTS "updated_by_name",
        DROP COLUMN IF EXISTS "updated_by",
        DROP COLUMN IF EXISTS "updated_at",
        DROP COLUMN IF EXISTS "risk_level",
        DROP COLUMN IF EXISTS "owner",
        DROP COLUMN IF EXISTS "deprecated",
        DROP COLUMN IF EXISTS "version"
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sys_agent_tool"
        ADD COLUMN IF NOT EXISTS "version" integer NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS "owner" character varying(64),
        ADD COLUMN IF NOT EXISTS "risk_level" character varying(16)
          NOT NULL DEFAULT 'low',
        ADD COLUMN IF NOT EXISTS "deprecated" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "updated_at" timestamptz
          NOT NULL DEFAULT now(),
        ADD COLUMN IF NOT EXISTS "updated_by" uuid,
        ADD COLUMN IF NOT EXISTS "updated_by_name" character varying(64)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_tool_revision" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tool_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "action" character varying(16) NOT NULL DEFAULT 'update',
        "change_note" text,
        "source_version" integer,
        "snapshot" jsonb NOT NULL,
        "operator_id" uuid,
        "operator_name" character varying(64),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_tool_revision" PRIMARY KEY ("id"),
        CONSTRAINT "FK_agent_tool_revision_tool" FOREIGN KEY ("tool_id")
          REFERENCES "sys_agent_tool"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_agent_tool_revision_tool_version"
        ON "sys_agent_tool_revision" ("tool_id", "version")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_tool_revision_created"
        ON "sys_agent_tool_revision" ("tool_id", "created_at")
    `);

    // 现有工具补一条初始版本，后续回滚至少能回到当前状态
    await queryRunner.query(`
      INSERT INTO "sys_agent_tool_revision"
        ("tool_id", "version", "action", "change_note", "snapshot")
      SELECT
        t."id",
        1,
        'seed',
        '初始登记',
        jsonb_build_object(
          'description', t."description",
          'enabled', t."enabled",
          'owner', t."owner",
          'riskLevel', t."risk_level",
          'deprecated', t."deprecated"
        )
      FROM "sys_agent_tool" t
      WHERE NOT EXISTS (
        SELECT 1 FROM "sys_agent_tool_revision" r
        WHERE r."tool_id" = t."id" AND r."version" = 1
      )
    `);
  }
}
