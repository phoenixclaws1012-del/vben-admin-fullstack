import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 运行结束时间落库 + span 状态复合索引。
 *
 * - `sys_agent_run.finished_at`：成功/失败/停止都写入的真实结束时间；
 *   历史行按 `created_at + latency_ms * interval '1 millisecond'` 回填
 *   （仅回填 latency_ms 非空、finished_at 仍为空的行）。
 * - `sys_agent_span (run_id, status)` 复合索引：支撑按 run 查失败/在途 span，
 *   与 `IDX_agent_span_run (run_id, started_at)` 并存。
 */
export class AgentRunTiming1796652000000 implements MigrationInterface {
  name = 'AgentRunTiming1796652000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_agent_span_run_status"`);
    await queryRunner.query(
      `ALTER TABLE "sys_agent_run" DROP COLUMN IF EXISTS "finished_at"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sys_agent_run"
        ADD COLUMN IF NOT EXISTS "finished_at" timestamp with time zone
    `);
    // 历史行由开始时间 + 耗时推导结束时间；latency_ms 为空的行无法推导，留空
    await queryRunner.query(`
      UPDATE "sys_agent_run"
      SET "finished_at" = "created_at" + "latency_ms" * interval '1 millisecond'
      WHERE "latency_ms" IS NOT NULL
        AND "finished_at" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_span_run_status"
      ON "sys_agent_span" ("run_id", "status")
    `);
  }
}
