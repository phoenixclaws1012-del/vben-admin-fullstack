import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1796554214154 implements MigrationInterface {
  name = 'InitialSchema1796554214154';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9e7164b2f1ea1348bc0eb0a7da"`,
    );
    await queryRunner.query(`DROP TABLE "sys_user"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cf51756dc07761fea6b351e061"`,
    );
    await queryRunner.query(`DROP TABLE "sys_role"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_300914d18f3d16b0c3a631e8be"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5f96ca86bb4964087d55f857e6"`,
    );
    await queryRunner.query(`DROP TABLE "sys_menu"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_74d0045ff7fab9f67adc0b1bda"`,
    );
    await queryRunner.query(`DROP TABLE "sys_dict_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1c2061531f8766973b79e517f0"`,
    );
    await queryRunner.query(`DROP TABLE "sys_dict_data"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4f0b0b6eb0132841802c9284e7"`,
    );
    await queryRunner.query(`DROP TABLE "sys_dept"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TABLE "sys_dept" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "pid" character varying(64), "name" character varying(64) NOT NULL, "status" integer NOT NULL DEFAULT '1', "remark" character varying(255), "sort" integer NOT NULL DEFAULT '0', "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_bcff95950c9e1012cf91f2d3134" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4f0b0b6eb0132841802c9284e7" ON "sys_dept" ("pid") `,
    );
    await queryRunner.query(
      `CREATE TABLE "sys_dict_data" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "dict_code" character varying(64) NOT NULL, "label" character varying(128) NOT NULL, "value" character varying(128) NOT NULL, "color" character varying(32), "sort" integer NOT NULL DEFAULT '0', "status" integer NOT NULL DEFAULT '1', "remark" character varying(255), "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_a1acfaeca3fda80d2598cf0a2b0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1c2061531f8766973b79e517f0" ON "sys_dict_data" ("dict_code") `,
    );
    await queryRunner.query(
      `CREATE TABLE "sys_dict_type" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(64) NOT NULL, "code" character varying(64) NOT NULL, "status" integer NOT NULL DEFAULT '1', "remark" character varying(255), "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_d19dd3a7b82c198dc6fe86bfaf1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_74d0045ff7fab9f67adc0b1bda" ON "sys_dict_type" ("code") `,
    );
    await queryRunner.query(
      `CREATE TABLE "sys_menu" ("id" character varying(64) NOT NULL, "pid" character varying(64), "name" character varying(64) NOT NULL, "path" character varying(255), "component" character varying(255), "redirect" character varying(255), "type" character varying(16) NOT NULL DEFAULT 'menu', "auth_code" character varying(128), "status" integer NOT NULL DEFAULT '1', "sort" integer NOT NULL DEFAULT '0', "meta" jsonb NOT NULL DEFAULT '{}'::jsonb, "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8b22e66a03950819c40639e58f8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5f96ca86bb4964087d55f857e6" ON "sys_menu" ("pid") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_300914d18f3d16b0c3a631e8be" ON "sys_menu" ("name") `,
    );
    await queryRunner.query(
      `CREATE TABLE "sys_role" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(64) NOT NULL, "code" character varying(64) NOT NULL, "status" integer NOT NULL DEFAULT '1', "remark" character varying(255), "permissions" jsonb NOT NULL DEFAULT '[]'::jsonb, "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_12875ba0686cf845f353704dc7b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_cf51756dc07761fea6b351e061" ON "sys_role" ("code") `,
    );
    await queryRunner.query(
      `CREATE TABLE "sys_user" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "username" character varying(64) NOT NULL, "password" character varying(128) NOT NULL, "name" character varying(64) NOT NULL, "gender" integer NOT NULL DEFAULT '0', "status" integer NOT NULL DEFAULT '1', "dept_id" character varying(64), "remark" character varying(255), "roles" jsonb NOT NULL DEFAULT '[]'::jsonb, "home_path" character varying(255) NOT NULL DEFAULT '/dashboard/workspace', "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_b286272b5d723fa76dca97a159e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_9e7164b2f1ea1348bc0eb0a7da" ON "sys_user" ("username") `,
    );
  }
}
