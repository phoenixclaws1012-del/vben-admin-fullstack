import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 导入导出任务记录。
 *
 * 记录既有用户/日志/字典导入导出的结果与错误文件，不改动文件处理逻辑。
 */
export class SysTransferTask1796556000000 implements MigrationInterface {
  name = 'SysTransferTask1796556000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_transfer_task"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_transfer_task" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "kind" varchar(16) NOT NULL,
        "module" varchar(32) NOT NULL,
        "file_name" varchar(255) NOT NULL,
        "total" int NOT NULL DEFAULT 0,
        "success" int NOT NULL DEFAULT 0,
        "failed" int NOT NULL DEFAULT 0,
        "status" varchar(16) NOT NULL,
        "message" varchar(500),
        "error_file" text,
        "operator_id" varchar(64),
        "operator_name" varchar(64),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_transfer_task" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_transfer_kind" ON "sys_transfer_task" ("kind")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_transfer_module" ON "sys_transfer_task" ("module")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_transfer_status" ON "sys_transfer_task" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_transfer_time" ON "sys_transfer_task" ("create_time")`,
    );
  }
}
