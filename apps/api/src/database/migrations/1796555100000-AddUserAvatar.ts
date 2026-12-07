import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 用户表增加头像地址字段。
 */
export class AddUserAvatar1796555100000 implements MigrationInterface {
  name = 'AddUserAvatar1796555100000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" DROP COLUMN IF EXISTS "avatar"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" ADD COLUMN IF NOT EXISTS "avatar" character varying(255)`,
    );
  }
}
