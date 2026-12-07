import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 部门增加负责人、联系电话、邮箱字段。
 */
export class AddDeptContact1796555000000 implements MigrationInterface {
  name = 'AddDeptContact1796555000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_dept" DROP COLUMN IF EXISTS "email"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_dept" DROP COLUMN IF EXISTS "phone"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_dept" DROP COLUMN IF EXISTS "leader"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_dept" ADD COLUMN IF NOT EXISTS "leader" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_dept" ADD COLUMN IF NOT EXISTS "phone" character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_dept" ADD COLUMN IF NOT EXISTS "email" character varying(128)`,
    );
  }
}
