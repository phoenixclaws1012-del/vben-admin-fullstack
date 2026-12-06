import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 为用户增加个人简介字段，供个人中心展示与编辑。
 */
export class AddUserIntroduction1796554400000 implements MigrationInterface {
  name = 'AddUserIntroduction1796554400000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" DROP COLUMN IF EXISTS "introduction"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" ADD COLUMN IF NOT EXISTS "introduction" character varying(255)`,
    );
  }
}
