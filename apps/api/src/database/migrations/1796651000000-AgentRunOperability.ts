import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 运行记录可运营：span 状态列 + 会话重放溯源列。
 *
 * - `sys_agent_span.status`：running / succeeded / failed / stopped，默认 succeeded；
 *   历史上 `ended_at IS NULL` 的在途 span 回填为 running。
 * - `sys_agent_session.replay_of_run_id`：记录该会话由哪条原运行重放而来，可空。
 */
export class AgentRunOperability1796651000000 implements MigrationInterface {
  name = 'AgentRunOperability1796651000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_agent_session" DROP COLUMN IF EXISTS "replay_of_run_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_agent_span" DROP COLUMN IF EXISTS "status"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sys_agent_span"
        ADD COLUMN IF NOT EXISTS "status" character varying(16)
        NOT NULL DEFAULT 'succeeded'
    `);
    // 历史在途记录（结束时间为空）无法推导终态，统一标记为 running
    await queryRunner.query(`
      UPDATE "sys_agent_span"
      SET "status" = 'running'
      WHERE "ended_at" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "sys_agent_session"
        ADD COLUMN IF NOT EXISTS "replay_of_run_id" uuid
    `);
  }
}
