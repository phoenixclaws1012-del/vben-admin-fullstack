import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agent 用户记忆与评测用例。
 *
 * 记忆只记慢变量（部门、默认口径、长期指令），一次性条件与当轮数字不入库；
 * 同 key 更新时旧记录置 archived，不物理删除。
 */
export class AgentMemoryEval1796643000000 implements MigrationInterface {
  name = 'AgentMemoryEval1796643000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_agent_user_memory" WHERE "user_id" =
       '11111111-1111-4111-8111-111111111101'`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_eval_case" WHERE "agent_key" = 'statistics'`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_eval_case"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_user_memory"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_user_memory" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "key" character varying(64) NOT NULL,
        "kind" character varying(16) NOT NULL DEFAULT 'fact',
        "value" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "confidence" numeric(3,2) NOT NULL DEFAULT 1.00,
        "source" character varying(16) NOT NULL DEFAULT 'manual',
        "evidence_message_id" uuid,
        "status" character varying(16) NOT NULL DEFAULT 'active',
        "last_used_at" TIMESTAMP WITH TIME ZONE,
        "expires_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_user_memory_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sys_agent_user_memory_key" UNIQUE ("user_id", "key")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_user_memory_status"
      ON "sys_agent_user_memory" ("user_id", "status", "last_used_at" DESC)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_eval_case" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "agent_key" character varying(64) NOT NULL,
        "input" text NOT NULL,
        "expected_metrics" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "expected_values" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "enabled" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_eval_case_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_eval_case_agent"
      ON "sys_agent_eval_case" ("agent_key", "enabled")
    `);

    await queryRunner.query(`
      INSERT INTO "sys_agent_user_memory"
        ("user_id", "key", "kind", "value", "confidence", "source", "status",
         "last_used_at", "expires_at")
      VALUES
        ('11111111-1111-4111-8111-111111111101', 'dept', 'fact',
         '{"deptId":"11111111-1111-4111-8111-111111111106","deptName":"前端组"}'::jsonb,
         1.00, 'manual', 'active', now() - interval '1 day', now() + interval '364 days'),
        ('11111111-1111-4111-8111-111111111101', 'default_time_range',
         'preference', '{"type":"month","value":"current"}'::jsonb,
         0.95, 'manual', 'active', now() - interval '2 days', now() + interval '363 days'),
        ('11111111-1111-4111-8111-111111111101', 'currency_unit', 'preference',
         '{"unit":"CNY","display":"万元"}'::jsonb, 0.90, 'manual', 'active',
         now() - interval '10 days', now() + interval '355 days')
      ON CONFLICT ("user_id", "key") DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "sys_agent_eval_case"
        ("agent_key", "input", "expected_metrics", "expected_values", "tags")
      VALUES
        ('statistics', '本月新增用户有多少？', '["new_users"]'::jsonb,
         '[{"metric":"new_users","unit":"人"}]'::jsonb, '["基础","时间槽位"]'::jsonb),
        ('statistics', '上周登录失败了多少次', '["failed_logins"]'::jsonb,
         '[{"metric":"failed_logins","unit":"次"}]'::jsonb, '["同义词","时间槽位"]'::jsonb),
        ('statistics', '按部门看新增用户分布', '["new_users"]'::jsonb,
         '[{"metric":"new_users","dimension":"dept_id"}]'::jsonb, '["分组"]'::jsonb),
        ('statistics', '上个月的操作次数环比呢', '["operations"]'::jsonb,
         '[{"metric":"operations"}]'::jsonb, '["多轮","环比"]'::jsonb),
        ('statistics', '系统里一共有多少用户数', '["total_users"]'::jsonb,
         '[{"metric":"total_users","unit":"人"}]'::jsonb, '["总数"]'::jsonb)
      ON CONFLICT DO NOTHING
    `);
  }
}
