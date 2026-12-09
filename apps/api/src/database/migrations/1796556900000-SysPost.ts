import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 岗位管理：新增 `sys_post` 表与用户岗位关联，并挂到「权限与组织」分组。
 *
 * 岗位只做组织画像，不参与权限判断；用户通过 `post_ids` 关联多个岗位。
 * 旧库需要执行本迁移补齐表、菜单与管理员权限，新库由 synchronize 与种子完成。
 */
export class SysPost1796556900000 implements MigrationInterface {
  name = 'SysPost1796556900000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_menu" WHERE "id" IN ('215', '21501', '21502', '21503')`,
    );
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" - '215' - '21502'
      WHERE "permissions" ?| array['215', '21502']
    `);
    await queryRunner.query(`
      DELETE FROM "sys_post"
      WHERE "id" IN (
        '22222222-2222-4222-8222-222222222201',
        '22222222-2222-4222-8222-222222222202',
        '22222222-2222-4222-8222-222222222203',
        '22222222-2222-4222-8222-222222222204'
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "sys_user" DROP COLUMN IF EXISTS "post_ids"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_post"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_post" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(64) NOT NULL,
        "name" character varying(64) NOT NULL,
        "sort" integer NOT NULL DEFAULT '0',
        "status" integer NOT NULL DEFAULT '1',
        "remark" character varying(255),
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_post_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_sys_post_code"
      ON "sys_post" ("code")
    `);

    // 用户岗位关联：默认空数组，保持与 roles 一致的 jsonb 结构
    await queryRunner.query(`
      ALTER TABLE "sys_user"
      ADD COLUMN IF NOT EXISTS "post_ids" jsonb NOT NULL DEFAULT '[]'::jsonb
    `);

    // 菜单：挂在「权限与组织」(220) 下，排在部门之后
    await queryRunner.query(`
      INSERT INTO "sys_menu"
        ("id", "pid", "name", "path", "component", "redirect", "type", "auth_code", "status", "sort", "meta")
      VALUES
        ('215', '220', 'SystemPost', '/system/post', '/system/access/post/list', NULL, 'menu',
         'System:Post:List', 1, 50,
         '{"icon":"mdi:badge-account-horizontal-outline","order":50,"title":"system.post.title"}'::jsonb),
        ('21501', '215', 'SystemPostCreate', NULL, NULL, NULL, 'button',
         'System:Post:Create', 1, 1, '{"title":"common.create"}'::jsonb),
        ('21502', '215', 'SystemPostEdit', NULL, NULL, NULL, 'button',
         'System:Post:Edit', 1, 2, '{"title":"common.edit"}'::jsonb),
        ('21503', '215', 'SystemPostDelete', NULL, NULL, NULL, 'button',
         'System:Post:Delete', 1, 3, '{"title":"common.delete"}'::jsonb)
      ON CONFLICT ("id") DO NOTHING
    `);

    // 管理员默认可见岗位列表并可编辑；创建/删除仍只给超管
    await queryRunner.query(`
      UPDATE "sys_role"
      SET "permissions" = "permissions" || '["215","21502"]'::jsonb
      WHERE "code" = 'admin'
        AND NOT ("permissions" @> '["215","21502"]'::jsonb)
    `);

    // 演示岗位：固定 UUID，便于种子与旧库对齐
    await queryRunner.query(`
      INSERT INTO "sys_post" ("id", "code", "name", "sort", "status", "remark")
      VALUES
        ('22222222-2222-4222-8222-222222222201', 'architect', '架构师', 1, 1, '负责系统架构与技术选型'),
        ('22222222-2222-4222-8222-222222222202', 'frontend', '前端开发', 2, 1, '负责 Web 端页面与交互'),
        ('22222222-2222-4222-8222-222222222203', 'product', '产品经理', 3, 1, '负责需求与产品设计'),
        ('22222222-2222-4222-8222-222222222204', 'consultant', '实施顾问', 4, 1, '负责交付实施与客户培训')
      ON CONFLICT ("code") DO NOTHING
    `);

    // 给演示账号补岗位，已有岗位的用户不覆盖
    await queryRunner.query(`
      UPDATE "sys_user" AS u
      SET "post_ids" = v."post_ids"
      FROM (VALUES
        ('vben', '["22222222-2222-4222-8222-222222222201"]'::jsonb),
        ('admin', '["22222222-2222-4222-8222-222222222201"]'::jsonb),
        ('jack', '["22222222-2222-4222-8222-222222222202"]'::jsonb),
        ('hexin', '["22222222-2222-4222-8222-222222222203"]'::jsonb),
        ('liuyang', '["22222222-2222-4222-8222-222222222204"]'::jsonb)
      ) AS v("username", "post_ids")
      WHERE u."username" = v."username"
        AND u."post_ids" = '[]'::jsonb
    `);
  }
}
