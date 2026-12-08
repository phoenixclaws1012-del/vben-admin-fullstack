import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 部门负责人从文本姓名改为绑定系统用户。
 *
 * 新增 `leader_id`，并把旧的 `leader` 文本按姓名唯一匹配到用户；
 * 匹配不到或存在重名的保留原文本，作为历史展示兜底。
 */
export class BindDeptLeader1796555200000 implements MigrationInterface {
  name = 'BindDeptLeader1796555200000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_sys_dept_leader_id"`);
    await queryRunner.query(
      `ALTER TABLE "sys_dept" DROP COLUMN IF EXISTS "leader_id"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_dept" ADD COLUMN IF NOT EXISTS "leader_id" character varying(64)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_sys_dept_leader_id" ON "sys_dept" ("leader_id")`,
    );
    await queryRunner.query(`
      UPDATE "sys_dept" d
      SET "leader_id" = u."id"
      FROM "sys_user" u
      WHERE d."leader" IS NOT NULL
        AND btrim(d."leader") <> ''
        AND u."name" = btrim(d."leader")
        AND (
          SELECT count(*)
          FROM "sys_user" u2
          WHERE u2."name" = btrim(d."leader")
        ) = 1
    `);
  }
}
