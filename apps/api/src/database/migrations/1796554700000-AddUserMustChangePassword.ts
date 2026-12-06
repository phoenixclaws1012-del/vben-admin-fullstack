import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 用户增加“首次登录必须修改密码”标记。
 *
 * 存量用户默认 false，避免升级后所有人都被强制改密；
 * 管理员新建用户或重置密码时，业务代码会写入 true。
 */
export class AddUserMustChangePassword1796554700000 implements MigrationInterface {
  name = 'AddUserMustChangePassword1796554700000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" DROP COLUMN IF EXISTS "must_change_password"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_user" ADD COLUMN IF NOT EXISTS "must_change_password" boolean NOT NULL DEFAULT false`,
    );
  }
}
