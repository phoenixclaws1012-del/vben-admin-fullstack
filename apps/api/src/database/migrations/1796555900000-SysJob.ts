import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 定时任务与执行记录。
 *
 * 单机调度，处理器白名单在代码中维护；执行记录只追加。
 */
export class SysJob1796555900000 implements MigrationInterface {
  name = 'SysJob1796555900000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_job_log"`);
    await queryRunner.query(`DROP TABLE "sys_job"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_job" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" varchar(64) NOT NULL,
        "handler" varchar(64) NOT NULL,
        "cron" varchar(64) NOT NULL,
        "status" int NOT NULL DEFAULT 0,
        "remark" varchar(255),
        "last_run_at" timestamptz,
        "last_status" int,
        "last_message" varchar(500),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        "update_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_job" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_job_handler" ON "sys_job" ("handler")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_job_status" ON "sys_job" ("status")`,
    );

    await queryRunner.query(
      `CREATE TABLE "sys_job_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "job_id" uuid NOT NULL,
        "job_name" varchar(64) NOT NULL,
        "handler" varchar(64) NOT NULL,
        "status" int NOT NULL DEFAULT 1,
        "message" varchar(500),
        "duration_ms" int NOT NULL DEFAULT 0,
        "trigger" varchar(16) NOT NULL DEFAULT 'cron',
        "create_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_job_log" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_job_log_job" ON "sys_job_log" ("job_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_job_log_time" ON "sys_job_log" ("create_time")`,
    );
  }
}
