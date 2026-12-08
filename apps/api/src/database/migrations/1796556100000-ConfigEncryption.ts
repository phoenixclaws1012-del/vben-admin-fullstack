import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 参数敏感值加密标记与变更审计。
 *
 * 存量敏感值由应用启动时加密，迁移只负责结构，避免在 SQL 中处理密钥。
 */
export class ConfigEncryption1796556100000 implements MigrationInterface {
  name = 'ConfigEncryption1796556100000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_config_log"`);
    await queryRunner.query(
      `ALTER TABLE "sys_config" DROP COLUMN "is_encrypted"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_config" ADD "is_encrypted" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `CREATE TABLE "sys_config_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "config_id" varchar(64) NOT NULL,
        "config_key" varchar(128) NOT NULL,
        "action" varchar(16) NOT NULL,
        "old_value" text,
        "new_value" text,
        "operator_id" varchar(64),
        "operator_name" varchar(64),
        "ip" varchar(64),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_config_log" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_config_log_config" ON "sys_config_log" ("config_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_config_log_time" ON "sys_config_log" ("create_time")`,
    );
  }
}
