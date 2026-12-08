import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 角色数据范围变更记录表。
 *
 * 操作日志只能看到「角色被修改」，无法还原数据范围从哪一档变到哪一档；
 * 这里独立建表，记录旧/新范围、部门列表与操作人。
 */
export class RoleScopeLog1796555500000 implements MigrationInterface {
  name = 'RoleScopeLog1796555500000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_role_scope_log"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_role_scope_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "role_id" uuid NOT NULL,
        "role_name" varchar(64) NOT NULL,
        "old_scope" int NOT NULL,
        "new_scope" int NOT NULL,
        "old_dept_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "new_dept_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "operator_id" varchar(64),
        "operator_name" varchar(64),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_role_scope_log" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_role_scope_log_role" ON "sys_role_scope_log" ("role_id", "create_time")`,
    );
  }
}
