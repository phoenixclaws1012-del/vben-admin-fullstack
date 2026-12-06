import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 创建操作日志表，并注册“日志管理”菜单与权限点。
 *
 * 已存在的库通过本迁移补齐；新库由种子数据直接生成。
 */
export class CreateSysLogAndMenu1796554500000 implements MigrationInterface {
  name = 'CreateSysLogAndMenu1796554500000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_menu" WHERE "id" IN ('207', '20701')`,
    );
    await queryRunner.query(
      `UPDATE "sys_role" SET "permissions" = "permissions" - '207' WHERE "code" = 'admin'`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_log"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_log" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid,
        "username" character varying(64),
        "name" character varying(64),
        "module" character varying(32) NOT NULL,
        "action" character varying(16) NOT NULL,
        "method" character varying(16) NOT NULL,
        "path" character varying(255) NOT NULL,
        "ip" character varying(64),
        "status" integer NOT NULL DEFAULT 1,
        "http_status" integer NOT NULL DEFAULT 200,
        "duration_ms" integer NOT NULL DEFAULT 0,
        "params" jsonb,
        "error_message" character varying(500),
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_log_create_time" ON "sys_log" ("create_time")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_log_username" ON "sys_log" ("username")`,
    );

    await queryRunner.query(
      `INSERT INTO "sys_menu"
        ("id", "pid", "name", "path", "component", "redirect", "type", "auth_code", "status", "sort", "meta")
       VALUES
        ('207', '2', 'SystemLog', '/system/log', '/system/log/list', NULL, 'menu', 'System:Log:List', 1, 7,
         '{"icon":"mdi:history","order":7,"title":"system.log.title"}'::jsonb),
        ('20701', '207', 'SystemLogClear', NULL, NULL, NULL, 'button', 'System:Log:Delete', 1, 1,
         '{"title":"system.log.clear"}'::jsonb)
       ON CONFLICT ("id") DO NOTHING`,
    );

    await queryRunner.query(
      `UPDATE "sys_role"
       SET "permissions" = "permissions" || '["207"]'::jsonb
       WHERE "code" = 'admin' AND NOT ("permissions" ? '207')`,
    );
  }
}
