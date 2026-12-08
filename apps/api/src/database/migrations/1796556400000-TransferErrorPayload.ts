import type { MigrationInterface, QueryRunner } from 'typeorm';

import { TableColumn } from 'typeorm';

/** 导入失败明细留存：加密保存失败行，供失败行重导与明细分页预览 */
export class TransferErrorPayload1796556400000 implements MigrationInterface {
  name = 'TransferErrorPayload1796556400000';

  /**
   * 回滚失败明细列。
   *
   * @param queryRunner 迁移执行器
   */
  async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('sys_transfer_task');
    if (!table) return;
    if (table.findColumnByName('error_payload')) {
      await queryRunner.dropColumn('sys_transfer_task', 'error_payload');
    }
  }

  /**
   * 增加失败明细列。
   *
   * 内容为 AES-256-GCM 密文，明文是 `{ rows: [...] }`；加密复用参数
   * 加密密钥 `CONFIG_ENCRYPTION_KEY`，库内不落明文密码。
   *
   * @param queryRunner 迁移执行器
   */
  async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('sys_transfer_task');
    if (!table) return;
    if (!table.findColumnByName('error_payload')) {
      await queryRunner.addColumn(
        'sys_transfer_task',
        new TableColumn({
          isNullable: true,
          name: 'error_payload',
          type: 'text',
        }),
      );
    }
  }
}
