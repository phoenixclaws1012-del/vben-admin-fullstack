import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 精简演示数据：只保留能说清功能的最少数据。
 *
 * - 部门：总部 → 研发中心（前端组、后端组）、产品设计部
 * - 用户：vben（超管）、admin（管理员）、jack（普通用户）、何欣、刘洋（停用示例）
 * - 负责人：总部→vben、研发中心→admin、产品设计部→何欣、前端组→jack、后端组→刘洋（停用）
 * - 日志：清空测试噪音（登录后自动产生新的记录）
 *
 * 全新库由 SeedService 写入同样的数据，这里只负责把已存在的演示库对齐。
 */
export class TrimDemoData1796555300000 implements MigrationInterface {
  name = 'TrimDemoData1796555300000';

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // 数据精简不可回滚，重新执行 seed 即可得到完整演示数据
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_user" WHERE "username" NOT IN ('vben', 'admin', 'jack', 'hexin', 'liuyang')`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_dept" WHERE "id" NOT IN (
        '11111111-1111-4111-8111-111111111101',
        '11111111-1111-4111-8111-111111111102',
        '11111111-1111-4111-8111-111111111103',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111107'
      )`,
    );

    // 负责人重绑：先清空，再按账号绑定固定演示负责人
    await queryRunner.query(
      `UPDATE "sys_dept" SET "leader_id" = NULL, "leader" = NULL`,
    );
    await queryRunner.query(
      `UPDATE "sys_dept" d SET "leader_id" = u."id"
       FROM "sys_user" u
       WHERE (d."id" = '11111111-1111-4111-8111-111111111101' AND u."username" = 'vben')
          OR (d."id" = '11111111-1111-4111-8111-111111111102' AND u."username" = 'admin')
          OR (d."id" = '11111111-1111-4111-8111-111111111103' AND u."username" = 'hexin')
          OR (d."id" = '11111111-1111-4111-8111-111111111106' AND u."username" = 'jack')
          OR (d."id" = '11111111-1111-4111-8111-111111111107' AND u."username" = 'liuyang')`,
    );

    // 归一化演示账号：刘洋固定在「后端组」且停用，用来演示「负责人已停用」
    await queryRunner.query(
      `UPDATE "sys_user" SET "status" = 0, "dept_id" = '11111111-1111-4111-8111-111111111107',
         "remark" = '已停用示例（后端组负责人）' WHERE "username" = 'liuyang'`,
    );

    // 清掉联调/测试产生的日志噪音
    await queryRunner.query(`DELETE FROM "sys_log"`);
    await queryRunner.query(`DELETE FROM "sys_login_log"`);
    await queryRunner.query(`DELETE FROM "sys_log_archive"`);
  }
}
