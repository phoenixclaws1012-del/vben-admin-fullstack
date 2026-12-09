import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agent 运行数据：会话、消息、artifact、run、span。
 *
 * 会话与消息长期保留供审计；artifact 7 天、run/span 90 天后清理
 * （清理任务在 P2 接入，这里先建好 `expires_at` 与时间索引）。
 * 演示数据使用固定 UUID，`down` 按主键精确删除。
 */
export class AgentCoreSchema1796641000000 implements MigrationInterface {
  name = 'AgentCoreSchema1796641000000';

  private readonly artifactIds = [
    '33333333-3333-4333-8333-333333333501',
    '33333333-3333-4333-8333-333333333502',
  ];

  private readonly messageIds = [
    '33333333-3333-4333-8333-333333333401',
    '33333333-3333-4333-8333-333333333402',
    '33333333-3333-4333-8333-333333333403',
  ];

  private readonly runId = '33333333-3333-4333-8333-333333333601';

  private readonly sessionIds = [
    '33333333-3333-4333-8333-333333333301',
    '33333333-3333-4333-8333-333333333302',
    '33333333-3333-4333-8333-333333333303',
  ];

  private readonly spanIds = [
    '33333333-3333-4333-8333-333333333701',
    '33333333-3333-4333-8333-333333333702',
    '33333333-3333-4333-8333-333333333703',
    '33333333-3333-4333-8333-333333333704',
    '33333333-3333-4333-8333-333333333705',
    '33333333-3333-4333-8333-333333333706',
  ];

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_agent_span" WHERE "run_id" = '${this.runId}'`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_run" WHERE "id" = '${this.runId}'`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_artifact" WHERE "session_id" IN (${this.sessionIds
        .map((id) => `'${id}'`)
        .join(', ')})`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_message" WHERE "session_id" IN (${this.sessionIds
        .map((id) => `'${id}'`)
        .join(', ')})`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_session" WHERE "id" IN (${this.sessionIds
        .map((id) => `'${id}'`)
        .join(', ')})`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_span"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_run"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_artifact"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_message"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_session"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_session" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "agent_key" character varying(64) NOT NULL,
        "agent_version" integer NOT NULL DEFAULT 1,
        "title" text,
        "state" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "summary" text,
        "summary_until_message_id" uuid,
        "last_active_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_session_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_session_user"
      ON "sys_agent_session" ("user_id", "last_active_at" DESC)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_message" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "session_id" uuid NOT NULL
          REFERENCES "sys_agent_session" ("id") ON DELETE CASCADE,
        "role" character varying(16) NOT NULL,
        "parts" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "model" character varying(64),
        "input_tokens" integer,
        "output_tokens" integer,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_message_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_message_session"
      ON "sys_agent_message" ("session_id", "created_at")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_artifact" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "session_id" uuid NOT NULL,
        "message_id" uuid,
        "type" character varying(16) NOT NULL,
        "payload" jsonb,
        "storage_path" text,
        "row_count" integer,
        "expires_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_artifact_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_artifact_session"
      ON "sys_agent_artifact" ("session_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_artifact_expires"
      ON "sys_agent_artifact" ("expires_at")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_run" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "session_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "agent_key" character varying(64) NOT NULL,
        "agent_version" integer NOT NULL DEFAULT 1,
        "status" character varying(16) NOT NULL DEFAULT 'running',
        "degraded" boolean NOT NULL DEFAULT false,
        "latency_ms" integer,
        "cost" numeric(12,6) NOT NULL DEFAULT 0,
        "model" character varying(64),
        "input_tokens" integer NOT NULL DEFAULT 0,
        "output_tokens" integer NOT NULL DEFAULT 0,
        "error_code" character varying(64),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_run_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_run_session"
      ON "sys_agent_run" ("session_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_run_agent"
      ON "sys_agent_run" ("agent_key", "created_at")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_span" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "run_id" uuid NOT NULL
          REFERENCES "sys_agent_run" ("id") ON DELETE CASCADE,
        "parent_id" uuid,
        "type" character varying(16) NOT NULL,
        "name" character varying(128) NOT NULL,
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "ended_at" TIMESTAMP WITH TIME ZONE,
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_span_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_span_run"
      ON "sys_agent_span" ("run_id", "started_at")
    `);

    // 演示数据：一个统计会话，含一问一答和两个 artifact
    await queryRunner.query(
      `
      INSERT INTO "sys_agent_session"
        ("id", "user_id", "agent_key", "agent_version", "title", "state",
         "summary", "last_active_at", "created_at")
      VALUES
        ('${this.sessionIds[0]}', '11111111-1111-4111-8111-111111111101',
         'statistics', 2, '本月新增用户趋势',
         '{"facts":{"metric":"new_users","timeRange":{"type":"month","value":"current"},"dimension":"dept"}}'::jsonb,
         '用户关心本月新增用户按部门分布，已确认指标为新增用户数。',
         now() - interval '20 minutes', now() - interval '1 hour'),
        ('${this.sessionIds[1]}', '11111111-1111-4111-8111-111111111101',
         'statistics', 2, '上周登录失败次数',
         '{"facts":{"metric":"failed_logins","timeRange":{"type":"week","value":"last"}}}'::jsonb,
         NULL, now() - interval '2 days', now() - interval '2 days'),
        ('${this.sessionIds[2]}', '11111111-1111-4111-8111-111111111102',
         'statistics', 2, '导入任务失败率',
         '{"facts":{"metric":"transfer_tasks"}}'::jsonb,
         NULL, now() - interval '5 days', now() - interval '5 days')
      ON CONFLICT ("id") DO NOTHING
    `,
    );

    await queryRunner.query(
      `
      INSERT INTO "sys_agent_message"
        ("id", "session_id", "role", "parts", "model", "input_tokens",
         "output_tokens", "created_at")
      VALUES
        ('${this.messageIds[0]}', '${this.sessionIds[0]}', 'user',
         '[{"type":"text","text":"本月新增用户按部门怎么分布？"}]'::jsonb,
         NULL, NULL, NULL, now() - interval '1 hour'),
        ('${this.messageIds[1]}', '${this.sessionIds[0]}', 'assistant',
         '[{"type":"text","text":"本月新增 128 人，研发中心 74 人、产品设计部 32 人、总部 22 人。"},
           {"type":"data-artifact","data":{"type":"chart","markType":"bar","dimension":"dept","categories":["研发中心","产品设计部","总部"],"measures":["new_users"],"series":[{"name":"新增用户","data":[74,32,22]}]}},
           {"type":"data-artifact","data":{"type":"table","artifactId":"${this.artifactIds[1]}","columns":["部门","新增用户"],"rowCount":3,"preview":[{"部门":"研发中心","新增用户":74}]}}]'::jsonb,
         'standard-chat', 3120, 210, now() - interval '55 minutes'),
        ('${this.messageIds[2]}', '${this.sessionIds[0]}', 'assistant',
         '[{"type":"text","text":"数据只统计你有权限查看的部门。"}]'::jsonb,
         'backup-chat', 860, 48, now() - interval '20 minutes')
      ON CONFLICT ("id") DO NOTHING
    `,
    );

    await queryRunner.query(
      `
      INSERT INTO "sys_agent_artifact"
        ("id", "session_id", "message_id", "type", "payload", "storage_path",
         "row_count", "expires_at", "created_at")
      VALUES
        ('${this.artifactIds[0]}', '${this.sessionIds[0]}', '${this.messageIds[1]}',
         'chart',
         '{"markType":"bar","dimension":"dept","categories":["研发中心","产品设计部","总部"],"measures":["new_users"],"series":[{"name":"新增用户","data":[74,32,22]}]}'::jsonb,
         NULL, NULL, now() + interval '7 days', now() - interval '55 minutes'),
        ('${this.artifactIds[1]}', '${this.sessionIds[0]}', '${this.messageIds[1]}',
         'table',
         '{"columns":["部门","新增用户"],"rows":[{"部门":"研发中心","新增用户":74},{"部门":"产品设计部","新增用户":32},{"部门":"总部","新增用户":22}]}'::jsonb,
         NULL, 3, now() + interval '7 days', now() - interval '55 minutes')
      ON CONFLICT ("id") DO NOTHING
    `,
    );

    await queryRunner.query(
      `
      INSERT INTO "sys_agent_run"
        ("id", "session_id", "user_id", "agent_key", "agent_version", "status",
         "degraded", "latency_ms", "cost", "model", "input_tokens",
         "output_tokens", "error_code", "created_at")
      VALUES
        ('${this.runId}', '${this.sessionIds[0]}',
         '11111111-1111-4111-8111-111111111101', 'statistics', 2,
         'succeeded', false, 1830, 0.008120, 'standard-chat', 3120, 210,
         NULL, now() - interval '55 minutes')
      ON CONFLICT ("id") DO NOTHING
    `,
    );

    await queryRunner.query(`
      INSERT INTO "sys_agent_span"
        ("id", "run_id", "parent_id", "type", "name", "started_at", "ended_at", "payload")
      VALUES
        ('${this.spanIds[0]}', '${this.runId}', NULL, 'route', 'route',
         now() - interval '55 minutes',
         now() - interval '55 minutes' + interval '30 milliseconds',
         '{"hit":"rule","candidates":["statistics"],"matched":"指标关键词"}'::jsonb),
        ('${this.spanIds[1]}', '${this.runId}', '${this.spanIds[0]}', 'agent',
         'agent:statistics',
         now() - interval '55 minutes' + interval '30 milliseconds',
         now() - interval '55 minutes' + interval '1800 milliseconds',
         '{"version":2,"degraded":false}'::jsonb),
        ('${this.spanIds[2]}', '${this.runId}', '${this.spanIds[1]}', 'llm', 'llm',
         now() - interval '55 minutes' + interval '40 milliseconds',
         now() - interval '55 minutes' + interval '600 milliseconds',
         '{"step":1,"model":"standard-chat","inputTokens":820,"outputTokens":64}'::jsonb),
        ('${this.spanIds[3]}', '${this.runId}', '${this.spanIds[1]}', 'tool',
         'tool:search_metrics',
         now() - interval '55 minutes' + interval '620 milliseconds',
         now() - interval '55 minutes' + interval '650 milliseconds',
         '{"rows":3,"artifact":null}'::jsonb),
        ('${this.spanIds[4]}', '${this.runId}', '${this.spanIds[1]}', 'tool',
         'tool:query_metric',
         now() - interval '55 minutes' + interval '900 milliseconds',
         now() - interval '55 minutes' + interval '1100 milliseconds',
         '{"rows":3,"rowCount":3,"artifactId":"${this.artifactIds[1]}"}'::jsonb),
        ('${this.spanIds[5]}', '${this.runId}', '${this.spanIds[1]}', 'llm', 'llm',
         now() - interval '55 minutes' + interval '1120 milliseconds',
         now() - interval '55 minutes' + interval '1790 milliseconds',
         '{"step":3,"model":"standard-chat","inputTokens":2300,"outputTokens":146}'::jsonb)
      ON CONFLICT ("id") DO NOTHING
    `);
  }
}
