import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 系统管理菜单分组：把平铺的 14 个子菜单收进 4 个二级目录。
 *
 * 子菜单路径保持 `/system/xxx` 不变（前端支持子路由绝对路径），
 * 只调整 `pid` 与排序；已授权这些子菜单的角色同步补上分组目录 ID，
 * 避免父节点缺失导致菜单树被裁掉。
 */
export class MenuGrouping1796556500000 implements MigrationInterface {
  name = 'MenuGrouping1796556500000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "sys_menu" AS m
      SET "pid" = v."pid", "sort" = v."sort",
          "meta" = jsonb_set(m."meta", '{order}', to_jsonb(v."sort"))
      FROM (VALUES
        ('204', '2', 30), ('205', '2', 20), ('201', '2', 30), ('202', '2', 40),
        ('203', '2', 50), ('206', '2', 60), ('208', '2', 8), ('209', '2', 9),
        ('210', '2', 10), ('211', '2', 11), ('212', '2', 12), ('213', '2', 13),
        ('214', '2', 14), ('207', '2', 70)
      ) AS v("id", "pid", "sort")
      WHERE m."id" = v."id"
    `);
    await queryRunner.query(
      `DELETE FROM "sys_menu" WHERE "id" IN ('220', '221', '222', '223')`,
    );
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" - '220' - '221' - '222' - '223'
      WHERE "permissions" ?| array['220', '221', '222', '223']
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "sys_menu"
        ("id", "pid", "name", "path", "component", "redirect", "type", "auth_code", "status", "sort", "meta")
      VALUES
        ('220', '2', 'SystemAccess', '/system/access', NULL, NULL, 'catalog', NULL, 1, 1,
         '{"icon":"mdi:account-key-outline","order":1,"title":"system.access.title"}'::jsonb),
        ('221', '2', 'SystemSettings', '/system/settings', NULL, NULL, 'catalog', NULL, 1, 2,
         '{"icon":"mdi:tune-variant","order":2,"title":"system.settings.title"}'::jsonb),
        ('222', '2', 'SystemNotify', '/system/notify', NULL, NULL, 'catalog', NULL, 1, 3,
         '{"icon":"mdi:bell-ring-outline","order":3,"title":"system.notify.title"}'::jsonb),
        ('223', '2', 'SystemOps', '/system/ops', NULL, NULL, 'catalog', NULL, 1, 4,
         '{"icon":"mdi:monitor-dashboard","order":4,"title":"system.ops.title"}'::jsonb)
      ON CONFLICT ("id") DO NOTHING
    `);

    await queryRunner.query(`
      UPDATE "sys_menu" AS m
      SET "pid" = v."pid", "sort" = v."sort",
          "meta" = jsonb_set(m."meta", '{order}', to_jsonb(v."sort"))
      FROM (VALUES
        ('204', '220', 1), ('205', '220', 2), ('201', '220', 3), ('202', '220', 4),
        ('203', '221', 1), ('206', '221', 2), ('208', '221', 3),
        ('212', '222', 1), ('213', '222', 2), ('214', '222', 3),
        ('209', '223', 1), ('210', '223', 2), ('211', '223', 3), ('207', '223', 4)
      ) AS v("id", "pid", "sort")
      WHERE m."id" = v."id"
    `);

    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["220"]'::jsonb
      WHERE "code" <> 'super'
        AND "permissions" ?| array['204', '205', '201', '202']
        AND NOT ("permissions" ? '220')
    `);
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["221"]'::jsonb
      WHERE "code" <> 'super'
        AND "permissions" ?| array['203', '206', '208']
        AND NOT ("permissions" ? '221')
    `);
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["222"]'::jsonb
      WHERE "code" <> 'super'
        AND "permissions" ?| array['212', '213', '214']
        AND NOT ("permissions" ? '222')
    `);
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["223"]'::jsonb
      WHERE "code" <> 'super'
        AND "permissions" ?| array['209', '210', '211', '207']
        AND NOT ("permissions" ? '223')
    `);
  }
}
