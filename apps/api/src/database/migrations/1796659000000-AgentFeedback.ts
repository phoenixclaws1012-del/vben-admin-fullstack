import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 运行反馈：一条 run 一行，保存问答快照与运营处理状态。
 *
 * 反馈是质量闭环的入口，不替代 trace；run 被删除时同步清理反馈，
 * 但 run 本身按既有保留策略不主动删除。
 */
export class AgentFeedback1796659000000 implements MigrationInterface {
  name = 'AgentFeedback1796659000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_feedback"`);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_agent_message_run"
    `);
    await queryRunner.query(`
      ALTER TABLE "sys_agent_message"
        DROP COLUMN IF EXISTS "run_id"
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_feedback" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "session_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "user_name" character varying(64),
        "dept_id" uuid,
        "agent_key" character varying(64) NOT NULL,
        "agent_version" integer NOT NULL DEFAULT 1,
        "rating" character varying(8) NOT NULL,
        "reason_code" character varying(32),
        "comment" text,
        "question" text NOT NULL,
        "answer" text,
        "status" character varying(16) NOT NULL DEFAULT 'open',
        "handled_by" uuid,
        "handled_by_name" character varying(64),
        "handled_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_feedback" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_agent_feedback_run" UNIQUE ("run_id"),
        CONSTRAINT "FK_agent_feedback_run" FOREIGN KEY ("run_id")
          REFERENCES "sys_agent_run"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_feedback_agent"
        ON "sys_agent_feedback" ("agent_key", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_feedback_rating"
        ON "sys_agent_feedback" ("rating", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_feedback_status"
        ON "sys_agent_feedback" ("status", "created_at")
    `);
    await queryRunner.query(`
      ALTER TABLE "sys_agent_message"
        ADD COLUMN IF NOT EXISTS "run_id" uuid
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_message_run"
        ON "sys_agent_message" ("run_id", "created_at")
    `);
  }
}
