import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 修正用户性别字典与实体约定不一致的问题。
 *
 * 实体/契约约定：0 未知、1 男、2 女；旧字典误写为 0 女、2 未知。
 * 存量用户是按旧字典写入的，因此同步交换 0/2，保证页面显示不变。
 */
export class FixUserGenderDict1796554300000 implements MigrationInterface {
  name = 'FixUserGenderDict1796554300000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows = await queryRunner.query(
      `SELECT "label" FROM "sys_dict_data" WHERE "dict_code" = 'user_gender' AND "value" = '0' LIMIT 1`,
    );
    // 已经是旧口径（0=女）时无需回滚，避免重复执行把数据再翻转一次
    if (!rows?.[0] || rows[0].label !== '未知') return;
    await queryRunner.query(
      `UPDATE "sys_dict_data" SET "label" = '女', "sort" = 2 WHERE "dict_code" = 'user_gender' AND "value" = '0'`,
    );
    await queryRunner.query(
      `UPDATE "sys_dict_data" SET "label" = '未知', "sort" = 3 WHERE "dict_code" = 'user_gender' AND "value" = '2'`,
    );
    await queryRunner.query(
      `UPDATE "sys_user" SET "gender" = CASE WHEN "gender" = 0 THEN 2 WHEN "gender" = 2 THEN 0 ELSE "gender" END`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = await queryRunner.query(
      `SELECT "label" FROM "sys_dict_data" WHERE "dict_code" = 'user_gender' AND "value" = '0' LIMIT 1`,
    );
    // 新库种子已经是“0=未知”，此时不能再交换存量用户
    if (!rows?.[0] || rows[0].label === '未知') return;
    await queryRunner.query(
      `UPDATE "sys_dict_data" SET "label" = '未知', "sort" = 3 WHERE "dict_code" = 'user_gender' AND "value" = '0'`,
    );
    await queryRunner.query(
      `UPDATE "sys_dict_data" SET "label" = '女', "sort" = 2 WHERE "dict_code" = 'user_gender' AND "value" = '2'`,
    );
    await queryRunner.query(
      `UPDATE "sys_user" SET "gender" = CASE WHEN "gender" = 0 THEN 2 WHEN "gender" = 2 THEN 0 ELSE "gender" END`,
    );
  }
}
