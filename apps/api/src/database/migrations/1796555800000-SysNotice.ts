import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 通知公告与已读记录。
 *
 * 通知按状态与部门范围下发；已读记录用唯一索引保证重复标记幂等。
 */
export class SysNotice1796555800000 implements MigrationInterface {
  name = 'SysNotice1796555800000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_notice_read"`);
    await queryRunner.query(`DROP TABLE "sys_notice"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_notice" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "title" varchar(128) NOT NULL,
        "type" int NOT NULL DEFAULT 1,
        "status" int NOT NULL DEFAULT 0,
        "content" text NOT NULL,
        "dept_id" varchar(64),
        "include_child" boolean NOT NULL DEFAULT false,
        "publisher_id" varchar(64),
        "publisher_name" varchar(64),
        "published_at" timestamptz,
        "remark" varchar(255),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        "update_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_notice" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_notice_status" ON "sys_notice" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_notice_dept" ON "sys_notice" ("dept_id")`,
    );

    await queryRunner.query(
      `CREATE TABLE "sys_notice_read" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "notice_id" uuid NOT NULL,
        "user_id" varchar(64) NOT NULL,
        "read_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_notice_read" PRIMARY KEY ("id"),
        CONSTRAINT "uk_notice_read_notice_user" UNIQUE ("notice_id", "user_id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_notice_read_notice" ON "sys_notice_read" ("notice_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_notice_read_user" ON "sys_notice_read" ("user_id")`,
    );
  }
}
