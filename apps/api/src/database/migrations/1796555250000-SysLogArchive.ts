import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 补齐操作日志归档表。
 *
 * 历史原因：`sys_log_archive` 没有对应的建表迁移，开发环境靠 TypeORM
 * `synchronize` 自动建出来，纯迁移建库跑到 TrimDemoData 删除归档数据时会
 * 直接报 `relation "sys_log_archive" does not exist`。
 *
 * 用 IF NOT EXISTS 保证已有库（表由 synchronize 建过）重复执行为空操作。
 */
export class SysLogArchive1796555250000 implements MigrationInterface {
  name = 'SysLogArchive1796555250000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_log_archive"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "sys_log_archive" (
        "id" uuid NOT NULL,
        "action" character varying(16) NOT NULL,
        "module" character varying(32) NOT NULL,
        "method" character varying(16) NOT NULL,
        "path" character varying(255) NOT NULL,
        "status" integer NOT NULL DEFAULT 1,
        "http_status" integer NOT NULL DEFAULT 200,
        "duration_ms" integer NOT NULL DEFAULT 0,
        "error_message" character varying(500),
        "params" jsonb,
        "target_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "user_id" uuid,
        "username" character varying(64),
        "name" character varying(64),
        "ip" character varying(64),
        "create_time" timestamp with time zone NOT NULL,
        "archived_at" timestamp with time zone NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_log_archive" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_log_archive_create_time" ON "sys_log_archive" ("create_time")`,
    );
  }
}
