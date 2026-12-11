import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agent 变更记录菜单与权限。
 *
 * 21806 挂在 Agent 配置目录 218 下（避开已占用的 21805 知识库），
 * 只读审计列表；`admin` 默认授予，`super` 按通配放行，普通用户不可见。
 */
export class AgentAuditMenu1796654000000 implements MigrationInterface {
  name = 'AgentAuditMenu1796654000000';

  private readonly adminIds = ['21806'];

  private readonly menuIds = ['21806'];

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_menu" WHERE "id" IN (${this.menuIds
        .map((id) => `'${id}'`)
        .join(', ')})`,
    );
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = (
        SELECT COALESCE(jsonb_agg(value), '[]'::jsonb)
        FROM jsonb_array_elements("permissions") AS value
        WHERE value::text NOT IN (${this.adminIds
          .map((id) => `'"${id}"'`)
          .join(', ')})
      )
      WHERE "permissions" ?| array[${this.adminIds
        .map((id) => `'${id}'`)
        .join(', ')}]
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "sys_menu"
        ("id", "pid", "name", "path", "component", "redirect", "type",
         "auth_code", "status", "sort", "meta")
      VALUES
        ('21806', '218', 'AgentAudit', '/agent/audit',
         '/agent/audit/list', NULL, 'menu', 'Agent:Audit:List', 1, 6,
         '{"icon":"mdi:history","order":6,"title":"agent.audit.title"}'::jsonb)
      ON CONFLICT ("id") DO NOTHING
    `);

    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '${JSON.stringify(this.adminIds)}'::jsonb
      WHERE "code" = 'admin'
        AND NOT ("permissions" @> '${JSON.stringify(this.adminIds)}'::jsonb)
    `);

    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '${JSON.stringify(this.menuIds)}'::jsonb
      WHERE "code" = 'super'
        AND NOT ("permissions" @> '${JSON.stringify(this.menuIds)}'::jsonb)
    `);
  }
}
