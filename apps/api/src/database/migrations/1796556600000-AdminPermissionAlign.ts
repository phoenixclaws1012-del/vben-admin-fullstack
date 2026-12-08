import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 对齐内置 admin 角色的菜单权限。
 *
 * 角色种子只在空表时写入，后续新增菜单（导入导出、通知、任务等）不会补给
 * 已有库的 admin，导致分组目录存在但菜单树里看不到对应子项。这里按当前
 * 种子定义的一次性快照补齐缺失 ID，不删除 admin 已授予的其他权限。
 *
 * 服务监控（210）与缓存管理（211）按设计只给超管，不在此列表内。
 */
const ADMIN_MENU_IDS = [
  '1',
  '101',
  '102',
  '2',
  '220',
  '221',
  '222',
  '223',
  '201',
  '202',
  '203',
  '204',
  '205',
  '206',
  '207',
  '208',
  '209',
  '212',
  '213',
  '214',
  '20102',
  '20103',
  '20202',
  '20302',
  '20402',
  '20404',
  '20502',
  '20802',
  '21201',
  '21202',
  '21203',
  '21204',
  '21301',
  '21302',
  '21303',
  '21304',
  '21401',
];

export class AdminPermissionAlign1796556600000 implements MigrationInterface {
  name = 'AdminPermissionAlign1796556600000';

  public async down(): Promise<void> {
    // 权限补全是幂等的数据回填，回滚删除会连带清掉人工授予的权限，故不处理。
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    const ids = ADMIN_MENU_IDS.map((id) => `('${id}')`).join(', ');
    await queryRunner.query(`
      UPDATE "sys_role" AS r
      SET "permissions" = r."permissions" || (
        SELECT COALESCE(jsonb_agg(v."id"), '[]'::jsonb)
        FROM (VALUES ${ids}) AS v("id")
        WHERE NOT (r."permissions" ? v."id")
      )
      WHERE r."code" = 'admin'
    `);
  }
}
