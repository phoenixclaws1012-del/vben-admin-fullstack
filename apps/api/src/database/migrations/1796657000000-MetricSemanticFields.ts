import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 指标口径从「手写 SQL 表达式」升级为结构化语义：聚合方式 + 度量列 + 过滤条件。
 *
 * `expression` 保留为编译结果的缓存（展示、检索、审计用），
 * 查询时按 `aggregation` / `measure` / `filters` 重新编译并可参数化过滤值，
 * 不再把过滤条件拼成不可参数化的表达式文本。
 *
 * 历史数据只回填能确定语义的两种常见写法；其余保持 `custom`，
 * 继续使用人工表达式，不会被误改成不存在的口径。
 */
export class MetricSemanticFields1796657000000 implements MigrationInterface {
  name = 'MetricSemanticFields1796657000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_metric_definition" DROP COLUMN IF EXISTS "filters"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_metric_definition" DROP COLUMN IF EXISTS "measure"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_metric_definition" DROP COLUMN IF EXISTS "aggregation"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sys_metric_definition"
        ADD COLUMN IF NOT EXISTS "aggregation" character varying(16)
          NOT NULL DEFAULT 'custom',
        ADD COLUMN IF NOT EXISTS "measure" character varying(64),
        ADD COLUMN IF NOT EXISTS "filters" jsonb NOT NULL DEFAULT '[]'::jsonb
    `);

    // 纯计数：COUNT(*) → count + *
    await queryRunner.query(`
      UPDATE "sys_metric_definition"
      SET "aggregation" = 'count', "measure" = '*'
      WHERE "aggregation" = 'custom'
        AND regexp_replace(upper("expression"), '\\s+', '', 'g') = 'COUNT(*)'
    `);

    // 带单一状态过滤的计数：COUNT(*) FILTER (WHERE status = 0)
    await queryRunner.query(`
      UPDATE "sys_metric_definition"
      SET "aggregation" = 'count',
          "measure" = '*',
          "filters" = '[{"column":"status","op":"eq","value":0}]'::jsonb
      WHERE "aggregation" = 'custom'
        AND regexp_replace(upper("expression"), '\\s+', '', 'g')
            = 'COUNT(*)FILTER(WHERESTATUS=0)'
    `);
  }
}
