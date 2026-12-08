import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 部门负责人变更记录表。
 *
 * 操作日志只记录「谁改了部门」，无法还原负责人从谁换到谁；
 * 这里独立建表，记录部门、旧/新负责人与操作人。
 */
export class DeptLeaderLog1796555400000 implements MigrationInterface {
  name = 'DeptLeaderLog1796555400000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_dept_leader_log"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_dept_leader_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "dept_id" varchar(64) NOT NULL,
        "dept_name" varchar(64) NOT NULL,
        "old_leader_id" varchar(64),
        "old_leader_name" varchar(64),
        "new_leader_id" varchar(64),
        "new_leader_name" varchar(64),
        "operator_id" varchar(64),
        "operator_name" varchar(64),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_dept_leader_log" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_dept_leader_log_dept" ON "sys_dept_leader_log" ("dept_id", "create_time")`,
    );
  }
}
