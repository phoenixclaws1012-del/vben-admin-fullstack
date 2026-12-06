import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 角色增加数据范围配置。
 *
 * 默认“仅本人”，内置超级管理员与管理员保持“全部数据”，
 * 避免升级后现有管理员突然看不到数据。
 */
export class AddRoleDataScope1796554600000 implements MigrationInterface {
  name = 'AddRoleDataScope1796554600000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_role" DROP COLUMN IF EXISTS "dept_ids"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_role" DROP COLUMN IF EXISTS "data_scope"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_role" ADD COLUMN IF NOT EXISTS "data_scope" integer NOT NULL DEFAULT 5`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_role" ADD COLUMN IF NOT EXISTS "dept_ids" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    );
    await queryRunner.query(
      `UPDATE "sys_role" SET "data_scope" = 1 WHERE "code" IN ('super', 'admin')`,
    );
  }
}
