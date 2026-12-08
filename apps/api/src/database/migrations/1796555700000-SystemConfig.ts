import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 系统参数表。
 *
 * 保存初始密码策略、密码强度、分页与上传限制等运营参数；
 * 内置项由应用启动时补齐，因此迁移不写入数据。
 */
export class SystemConfig1796555700000 implements MigrationInterface {
  name = 'SystemConfig1796555700000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_config"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_config" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "config_key" varchar(128) NOT NULL,
        "config_value" text,
        "value_type" varchar(16) NOT NULL DEFAULT 'string',
        "category" varchar(32) NOT NULL DEFAULT 'basic',
        "is_builtin" boolean NOT NULL DEFAULT false,
        "is_public" boolean NOT NULL DEFAULT false,
        "is_secret" boolean NOT NULL DEFAULT false,
        "options" jsonb,
        "remark" varchar(255),
        "sort" int NOT NULL DEFAULT 0,
        "updated_by" varchar(64),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        "update_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_config" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_config_key" ON "sys_config" ("config_key")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_config_category" ON "sys_config" ("category")`,
    );
  }
}
