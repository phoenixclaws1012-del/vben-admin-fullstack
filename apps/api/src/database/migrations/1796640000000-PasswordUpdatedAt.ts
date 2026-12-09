import { MigrationInterface, QueryRunner } from 'typeorm';

/** 记录密码更新时间，供密码有效期策略判断 */
export class PasswordUpdatedAt1796640000000 implements MigrationInterface {
  name = 'PasswordUpdatedAt1796640000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" DROP COLUMN IF EXISTS "password_updated_at"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" ADD COLUMN IF NOT EXISTS "password_updated_at" timestamptz NOT NULL DEFAULT now()`,
    );
  }
}
