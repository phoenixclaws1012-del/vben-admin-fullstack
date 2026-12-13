import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 数据范围策略从指标配置收回到代码。
 *
 * - `sys_metric_definition.scope_tag`：删除。指标不再自己声明范围类型，
 *   由取数表的策略决定（见 `agent-tools/metric/metric-scope-policy.ts`），
 *   后台也就不存在「改成 none 绕过范围」的入口。
 * - 日志 / 任务表补主体列索引：关联键从 username 换成不可变主键后，
 *   按 user_id / operator_id 关联与过滤需要索引支撑。
 */
export class MetricScopePolicy1796656000000 implements MigrationInterface {
  name = 'MetricScopePolicy1796656000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_sys_login_log_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_sys_log_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_transfer_operator_id"`);
    // 旧值无法还原（历史上可能是 user / log / none），统一以 none 占位；
    // 代码已不再读取该列，回滚只保证表结构兼容。
    await queryRunner.query(`
      ALTER TABLE "sys_metric_definition"
        ADD COLUMN IF NOT EXISTS "scope_tag" character varying(16)
        NOT NULL DEFAULT 'none'
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_metric_definition" DROP COLUMN IF EXISTS "scope_tag"`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_login_log_user_id" ON "sys_login_log" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_sys_log_user_id" ON "sys_log" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_transfer_operator_id" ON "sys_transfer_task" ("operator_id")`,
    );
  }
}
