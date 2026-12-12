import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 指标治理：当前版本号、最后操作人与不可变版本快照。
 *
 * 每次新增、更新、YAML 导入或回滚都会追加一条 revision；运行侧仍只读
 * `sys_metric_definition` 的当前口径，回滚通过复制历史快照生成新版本。
 */
export class MetricGovernance1796660000000 implements MigrationInterface {
  name = 'MetricGovernance1796660000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "sys_metric_definition_revision"`,
    );
    await queryRunner.query(`
      ALTER TABLE "sys_metric_definition"
        DROP COLUMN IF EXISTS "updated_by_name",
        DROP COLUMN IF EXISTS "updated_by",
        DROP COLUMN IF EXISTS "updated_at",
        DROP COLUMN IF EXISTS "version"
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sys_metric_definition"
        ADD COLUMN IF NOT EXISTS "version" integer NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS "updated_at" timestamptz
          NOT NULL DEFAULT now(),
        ADD COLUMN IF NOT EXISTS "updated_by" uuid,
        ADD COLUMN IF NOT EXISTS "updated_by_name" character varying(64)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_metric_definition_revision" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "metric_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "action" character varying(16) NOT NULL DEFAULT 'update',
        "change_note" text,
        "source_version" integer,
        "snapshot" jsonb NOT NULL,
        "operator_id" uuid,
        "operator_name" character varying(64),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_metric_definition_revision" PRIMARY KEY ("id"),
        CONSTRAINT "FK_metric_definition_revision_metric" FOREIGN KEY
          ("metric_id") REFERENCES "sys_metric_definition"("id")
          ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_metric_revision_metric_version"
        ON "sys_metric_definition_revision" ("metric_id", "version")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_metric_revision_created"
        ON "sys_metric_definition_revision" ("metric_id", "created_at")
    `);

    // 现有指标补一条初始版本，后续回滚至少能回到上线时的口径
    await queryRunner.query(`
      INSERT INTO "sys_metric_definition_revision"
        ("metric_id", "version", "action", "change_note", "snapshot")
      SELECT
        m."id",
        1,
        'seed',
        '初始登记',
        jsonb_build_object(
          'aggregation', m."aggregation",
          'dimensions', m."dimensions",
          'expression', m."expression",
          'filters', m."filters",
          'key', m."key",
          'measure', m."measure",
          'name', m."name",
          'sourceTable', m."source_table",
          'status', m."status",
          'synonyms', m."synonyms",
          'timeField', m."time_field",
          'unit', m."unit"
        )
      FROM "sys_metric_definition" m
      WHERE NOT EXISTS (
        SELECT 1 FROM "sys_metric_definition_revision" r
        WHERE r."metric_id" = m."id" AND r."version" = 1
      )
    `);
  }
}
