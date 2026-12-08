import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 页面目录与菜单分组对齐：组件路径从 `views/system/<模块>` 改为
 * `views/system/<分组>/<模块>`，访问地址 `/system/xxx` 保持不变。
 *
 * 旧库的 `sys_menu.component` 是种子写入的静态字符串，不会随种子更新，
 * 因此需要在迁移里同步，否则前端按旧路径找不到页面组件。
 */
const PATH_MAP: Array<[string, string, string]> = [
  ['204', '/system/user/list', '/system/access/user/list'],
  ['205', '/system/role/list', '/system/access/role/list'],
  ['201', '/system/menu/list', '/system/access/menu/list'],
  ['202', '/system/dept/list', '/system/access/dept/list'],
  ['203', '/system/dict/list', '/system/settings/dict/list'],
  ['206', '/system/dict/data', '/system/settings/dict/data'],
  ['208', '/system/config/list', '/system/settings/config/list'],
  ['212', '/system/notice/list', '/system/notify/notice/list'],
  ['213', '/system/job/list', '/system/notify/job/list'],
  ['214', '/system/transfer/list', '/system/notify/transfer/list'],
  ['209', '/system/online/list', '/system/ops/online/list'],
  ['210', '/system/monitor/index', '/system/ops/monitor/index'],
  ['211', '/system/cache/list', '/system/ops/cache/list'],
  ['207', '/system/log/list', '/system/ops/log/list'],
];

export class ViewGroupingPaths1796556700000 implements MigrationInterface {
  name = 'ViewGroupingPaths1796556700000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [id, oldPath, newPath] of PATH_MAP) {
      await queryRunner.query(
        `UPDATE "sys_menu" SET "component" = $1 WHERE "id" = $2 AND "component" = $3`,
        [oldPath, id, newPath],
      );
    }
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [id, oldPath, newPath] of PATH_MAP) {
      await queryRunner.query(
        `UPDATE "sys_menu" SET "component" = $1 WHERE "id" = $2 AND "component" = $3`,
        [newPath, id, oldPath],
      );
    }
  }
}
