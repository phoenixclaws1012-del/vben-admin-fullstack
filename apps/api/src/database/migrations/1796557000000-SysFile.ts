import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 文件管理：新增 `sys_file` 表与「系统设置 → 文件管理」菜单。
 *
 * 文件本体存于 `uploads/`（或对象存储），本表只存元信息、哈希与引用计数。
 * 旧库执行本迁移补齐表与权限；新库由 synchronize 与种子完成。
 */
export class SysFile1796557000000 implements MigrationInterface {
  name = 'SysFile1796557000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_menu" WHERE "id" IN ('216', '21601', '21602')`,
    );
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" - '216' - '21601'
      WHERE "permissions" ?| array['216', '21601']
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_file"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_file" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "storage_key" character varying(512) NOT NULL,
        "url" character varying(512) NOT NULL,
        "mime" character varying(128) NOT NULL,
        "size" bigint NOT NULL,
        "hash" character varying(64) NOT NULL,
        "biz_type" character varying(32) NOT NULL DEFAULT 'common',
        "ref_count" integer NOT NULL DEFAULT 0,
        "uploader_id" uuid,
        "uploader_name" character varying(64),
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_file_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_sys_file_storage_key"
      ON "sys_file" ("storage_key")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_sys_file_hash" ON "sys_file" ("hash")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_sys_file_biz_type" ON "sys_file" ("biz_type")
    `);

    // 菜单：挂在「系统设置」(221) 下，排在参数配置之后
    await queryRunner.query(`
      INSERT INTO "sys_menu"
        ("id", "pid", "name", "path", "component", "redirect", "type", "auth_code", "status", "sort", "meta")
      VALUES
        ('216', '221', 'SystemFile', '/system/file', '/system/settings/file/list', NULL, 'menu',
         'System:File:List', 1, 4,
         '{"icon":"mdi:folder-multiple-outline","order":4,"title":"system.file.title"}'::jsonb),
        ('21601', '216', 'SystemFileUpload', NULL, NULL, NULL, 'button',
         'System:File:Upload', 1, 1, '{"title":"system.file.upload"}'::jsonb),
        ('21602', '216', 'SystemFileDelete', NULL, NULL, NULL, 'button',
         'System:File:Delete', 1, 2, '{"title":"common.delete"}'::jsonb)
      ON CONFLICT ("id") DO NOTHING
    `);

    // 管理员可查看与上传，删除与清理仍只给超管
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["216","21601"]'::jsonb
      WHERE "code" = 'admin'
        AND NOT ("permissions" @> '["216","21601"]'::jsonb)
    `);
  }
}
