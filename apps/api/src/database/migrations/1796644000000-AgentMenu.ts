import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agent 菜单与权限。
 *
 * 215/216 已被岗位、文件占用，Agent 使用独立顶级目录 217，
 * 下挂 21701（工作台）、218（配置目录，子菜单 21801–21804）、219（运行与链路）。
 * 权限码统一 `Agent:<模块>:<动作>`，发布与删除只给超管。
 */
export class AgentMenu1796644000000 implements MigrationInterface {
  name = 'AgentMenu1796644000000';

  /** 管理员默认拿到的菜单与按钮：列表 + 编辑，不含发布、删除 */
  private readonly adminIds = [
    '217',
    '21701',
    '218',
    '21801',
    '2180101',
    '21802',
    '2180201',
    '21803',
    '2180301',
    '2180302',
    '21804',
    '2180401',
    '2180402',
    '219',
  ];

  private readonly menuIds = [
    '217',
    '21701',
    '218',
    '21801',
    '2180101',
    '2180102',
    '21802',
    '2180201',
    '21803',
    '2180301',
    '2180302',
    '2180303',
    '21804',
    '2180401',
    '2180402',
    '219',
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
        ('217', NULL, 'Agent', '/agent', NULL, NULL, 'catalog',
         NULL, 1, 15,
         '{"icon":"mdi:robot-outline","order":15,"title":"agent.title"}'::jsonb),
        ('21701', '217', 'AgentWorkspace', '/agent/workspace',
         '/agent/workspace/index', NULL, 'menu', 'Agent:Workspace:Use', 1, 1,
         '{"icon":"mdi:robot-outline","order":1,"title":"agent.workspace.title"}'::jsonb),
        ('218', '217', 'AgentSettings', '/agent/settings', NULL, NULL, 'catalog',
         NULL, 1, 2,
         '{"icon":"mdi:robot-happy-outline","order":2,"title":"agent.settings.title"}'::jsonb),
        ('21801', '218', 'AgentDefinition', '/agent/definition',
         '/agent/definition/list', NULL, 'menu', 'Agent:Definition:List', 1, 1,
         '{"icon":"mdi:file-document-outline","order":1,"title":"agent.definition.title"}'::jsonb),
        ('2180101', '21801', 'AgentDefinitionEdit', NULL, NULL, NULL, 'button',
         'Agent:Definition:Edit', 1, 1, '{"title":"agent.definition.edit"}'::jsonb),
        ('2180102', '21801', 'AgentDefinitionPublish', NULL, NULL, NULL, 'button',
         'Agent:Definition:Publish', 1, 2, '{"title":"agent.definition.publish"}'::jsonb),
        ('21802', '218', 'AgentTool', '/agent/tool', '/agent/tool/list', NULL,
         'menu', 'Agent:Tool:List', 1, 2,
         '{"icon":"mdi:tools","order":2,"title":"agent.tool.title"}'::jsonb),
        ('2180201', '21802', 'AgentToolEdit', NULL, NULL, NULL, 'button',
         'Agent:Tool:Edit', 1, 1, '{"title":"agent.tool.edit"}'::jsonb),
        ('21803', '218', 'AgentMetric', '/agent/metric', '/agent/metric/list',
         NULL, 'menu', 'Agent:Metric:List', 1, 3,
         '{"icon":"mdi:chart-box-outline","order":3,"title":"agent.metric.title"}'::jsonb),
        ('2180301', '21803', 'AgentMetricCreate', NULL, NULL, NULL, 'button',
         'Agent:Metric:Create', 1, 1, '{"title":"agent.metric.create"}'::jsonb),
        ('2180302', '21803', 'AgentMetricEdit', NULL, NULL, NULL, 'button',
         'Agent:Metric:Edit', 1, 2, '{"title":"agent.metric.edit"}'::jsonb),
        ('2180303', '21803', 'AgentMetricDelete', NULL, NULL, NULL, 'button',
         'Agent:Metric:Delete', 1, 3, '{"title":"agent.metric.delete"}'::jsonb),
        ('21804', '218', 'AgentModel', '/agent/model', '/agent/model/list',
         NULL, 'menu', 'Agent:Model:List', 1, 4,
         '{"icon":"mdi:brain","order":4,"title":"agent.model.title"}'::jsonb),
        ('2180401', '21804', 'AgentModelEdit', NULL, NULL, NULL, 'button',
         'Agent:Model:Edit', 1, 1, '{"title":"agent.model.edit"}'::jsonb),
        ('2180402', '21804', 'AgentModelCreate', NULL, NULL, NULL, 'button',
         'Agent:Model:Create', 1, 2, '{"title":"agent.model.create"}'::jsonb),
        ('219', '217', 'AgentRun', '/agent/run', '/agent/run/list', NULL, 'menu',
         'Agent:Run:List', 1, 3,
         '{"icon":"mdi:transit-connection-variant","order":3,"title":"agent.run.title"}'::jsonb)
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
