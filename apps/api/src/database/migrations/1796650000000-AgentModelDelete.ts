import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 模型删除按钮权限。
 *
 * 挂在 21804（AgentModel）下，发布/删除类操作只给超管：
 * super 角色追加 2180403，admin 角色的显式权限不含该 id。
 */
export class AgentModelDelete1796650000000 implements MigrationInterface {
  name = 'AgentModelDelete1796650000000';

  private readonly menuId = '2180403';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_menu" WHERE "id" = '${this.menuId}'`,
    );
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = (
        SELECT COALESCE(jsonb_agg(value), '[]'::jsonb)
        FROM jsonb_array_elements("permissions") AS value
        WHERE value::text <> '"${this.menuId}"'
      )
      WHERE "permissions" ? '${this.menuId}'
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "sys_menu"
        ("id", "pid", "name", "path", "component", "redirect", "type",
         "auth_code", "status", "sort", "meta")
      VALUES
        ('2180403', '21804', 'AgentModelDelete', NULL, NULL, NULL, 'button',
         'Agent:Model:Delete', 1, 3, '{"title":"agent.model.delete"}'::jsonb)
      ON CONFLICT ("id") DO NOTHING
    `);

    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["${this.menuId}"]'::jsonb
      WHERE "code" = 'super'
        AND NOT ("permissions" @> '["${this.menuId}"]'::jsonb)
    `);
  }
}
