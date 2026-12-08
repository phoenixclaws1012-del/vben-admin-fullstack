import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 菜单回收站。
 *
 * 删除菜单会级联删除子树并清理角色权限，这里保存删除前的菜单快照
 * 与各角色被移除的权限，支持整棵子树恢复。
 */
export class MenuTrash1796555600000 implements MigrationInterface {
  name = 'MenuTrash1796555600000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sys_menu_trash"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "sys_menu_trash" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "root_id" varchar(64) NOT NULL,
        "root_name" varchar(128) NOT NULL,
        "menus" jsonb NOT NULL,
        "role_permissions" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "operator_id" varchar(64),
        "operator_name" varchar(64),
        "create_time" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_menu_trash" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_menu_trash_time" ON "sys_menu_trash" ("create_time")`,
    );
  }
}
