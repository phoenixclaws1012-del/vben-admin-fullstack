import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 创建登录日志表。
 */
export class CreateLoginLog1796554800000 implements MigrationInterface {
  name = 'CreateLoginLog1796554800000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_login_log"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_login_log" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid,
        "username" character varying(64),
        "name" character varying(64),
        "status" integer NOT NULL DEFAULT 1,
        "message" character varying(255),
        "ip" character varying(64),
        "browser" character varying(64),
        "os" character varying(64),
        "user_agent" character varying(500),
        "login_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_login_log_time" ON "sys_login_log" ("login_time")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_login_log_username" ON "sys_login_log" ("username")`,
    );
  }
}
