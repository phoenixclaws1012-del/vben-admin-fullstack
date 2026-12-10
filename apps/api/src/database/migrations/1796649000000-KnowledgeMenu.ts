import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P2.4 知识库菜单与权限。
 *
 * 21805 挂在 Agent 配置目录 218 下，不新增会话入口；按钮只给
 * 管理员与超管，普通用户是否可见仍由角色权限决定。
 */
export class KnowledgeMenu1796649000000 implements MigrationInterface {
  name = 'KnowledgeMenu1796649000000';

  private readonly adminIds = [
    '21805',
    '2180501',
    '2180502',
    '2180503',
    '2180504',
  ];

  private readonly menuIds = [
    '21805',
    '2180501',
    '2180502',
    '2180503',
    '2180504',
  ];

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
        ('21805', '218', 'AgentKnowledge', '/agent/knowledge',
         '/agent/knowledge/list', NULL, 'menu', 'Agent:Knowledge:List', 1, 5,
         '{"icon":"mdi:book-open-variant","order":5,"title":"agent.knowledge.title"}'::jsonb),
        ('2180501', '21805', 'AgentKnowledgeUpload', NULL, NULL, NULL, 'button',
         'Agent:Knowledge:Upload', 1, 1, '{"title":"agent.knowledge.upload"}'::jsonb),
        ('2180502', '21805', 'AgentKnowledgeReindex', NULL, NULL, NULL, 'button',
         'Agent:Knowledge:Reindex', 1, 2, '{"title":"agent.knowledge.reindex"}'::jsonb),
        ('2180503', '21805', 'AgentKnowledgeDelete', NULL, NULL, NULL, 'button',
         'Agent:Knowledge:Delete', 1, 3, '{"title":"agent.knowledge.delete"}'::jsonb),
        ('2180504', '21805', 'AgentKnowledgeSearch', NULL, NULL, NULL, 'button',
         'Agent:Knowledge:Search', 1, 4, '{"title":"agent.knowledge.search"}'::jsonb)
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
