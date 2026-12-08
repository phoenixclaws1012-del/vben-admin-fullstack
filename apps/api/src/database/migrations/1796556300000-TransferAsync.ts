import type { MigrationInterface, QueryRunner } from 'typeorm';

import { TableColumn, TableIndex } from 'typeorm';

/** 导入导出任务异步化：排队状态、载荷、结果文件与过期时间 */
export class TransferAsync1796556300000 implements MigrationInterface {
  name = 'TransferAsync1796556300000';

  /**
   * 回滚异步字段。
   *
   * @param queryRunner 迁移执行器
   */
  async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('sys_transfer_task');
    if (!table) return;
    const index = table.indices.find(
      (item) => item.name === 'IDX_transfer_task_expires_at',
    );
    if (index) {
      await queryRunner.dropIndex('sys_transfer_task', index);
    }
    const names = [
      'finished_at',
      'started_at',
      'worker_id',
      'retry_count',
      'expires_at',
      'file_path',
      'payload',
    ];
    for (const name of names) {
      if (table.findColumnByName(name)) {
        await queryRunner.dropColumn('sys_transfer_task', name);
      }
    }
  }

  /**
   * 扩展任务表。
   *
   * @param queryRunner 迁移执行器
   */
  async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('sys_transfer_task');
    if (!table) return;
    const columns: TableColumn[] = [];
    if (!table.findColumnByName('payload')) {
      columns.push(
        new TableColumn({
          isNullable: true,
          name: 'payload',
          type: 'jsonb',
        }),
      );
    }
    if (!table.findColumnByName('file_path')) {
      columns.push(
        new TableColumn({
          isNullable: true,
          length: '500',
          name: 'file_path',
          type: 'varchar',
        }),
      );
    }
    if (!table.findColumnByName('expires_at')) {
      columns.push(
        new TableColumn({
          isNullable: true,
          name: 'expires_at',
          type: 'timestamptz',
        }),
      );
    }
    if (!table.findColumnByName('retry_count')) {
      columns.push(
        new TableColumn({
          default: 0,
          isNullable: false,
          name: 'retry_count',
          type: 'int',
        }),
      );
    }
    if (!table.findColumnByName('worker_id')) {
      columns.push(
        new TableColumn({
          isNullable: true,
          length: '128',
          name: 'worker_id',
          type: 'varchar',
        }),
      );
    }
    if (!table.findColumnByName('started_at')) {
      columns.push(
        new TableColumn({
          isNullable: true,
          name: 'started_at',
          type: 'timestamptz',
        }),
      );
    }
    if (!table.findColumnByName('finished_at')) {
      columns.push(
        new TableColumn({
          isNullable: true,
          name: 'finished_at',
          type: 'timestamptz',
        }),
      );
    }
    if (columns.length > 0) {
      await queryRunner.addColumns('sys_transfer_task', columns);
    }
    if (!table.findColumnByName('expires_at')) {
      await queryRunner.createIndex(
        'sys_transfer_task',
        new TableIndex({
          columnNames: ['expires_at'],
          name: 'IDX_transfer_task_expires_at',
        }),
      );
    }
  }
}
