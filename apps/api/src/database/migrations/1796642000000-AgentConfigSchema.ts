import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agent 配置：供应商、模型、工具注册表、Agent 定义、指标目录。
 *
 * 定义按 `(key, version)` 存多版本，运行中的会话锁启动时的版本；
 * 模型密钥默认留空，由运维在页面或环境变量 `AGENT_MODEL_API_KEY` 注入，
 * 迁移里不写任何明文或占位密钥。
 */
export class AgentConfigSchema1796642000000 implements MigrationInterface {
  name = 'AgentConfigSchema1796642000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "sys_metric_definition" WHERE "key" IN
       ('new_users', 'total_users', 'logins', 'failed_logins', 'operations')`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_definition" WHERE "key" IN ('statistics', 'report-draft')`,
    );
    await queryRunner.query(`DELETE FROM "sys_agent_tool" WHERE "key" IN
      ('search_metrics', 'describe_metric', 'query_metric', 'render_chart', 'clarify')`);
    await queryRunner.query(
      `DELETE FROM "sys_agent_model" WHERE "key" IN
       ('router-mini', 'standard-chat', 'backup-chat', 'strong-chat')`,
    );
    await queryRunner.query(
      `DELETE FROM "sys_agent_model_provider" WHERE "code" IN ('primary', 'backup')`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_metric_definition"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_definition"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_tool"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_model"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sys_agent_model_provider"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_model_provider" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(64) NOT NULL,
        "name" character varying(64) NOT NULL,
        "base_url" character varying(255) NOT NULL,
        "api_key_cipher" text,
        "timeout_ms" integer NOT NULL DEFAULT 20000,
        "max_retries" integer NOT NULL DEFAULT 1,
        "enabled" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_model_provider_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sys_agent_model_provider_code" UNIQUE ("code")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_model" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "key" character varying(64) NOT NULL,
        "provider_id" uuid NOT NULL
          REFERENCES "sys_agent_model_provider" ("id") ON DELETE CASCADE,
        "model_id" character varying(128) NOT NULL,
        "context_window" integer NOT NULL DEFAULT 32768,
        "max_output" integer NOT NULL DEFAULT 2048,
        "price_in" numeric(12,4) NOT NULL DEFAULT 0,
        "price_out" numeric(12,4) NOT NULL DEFAULT 0,
        "capabilities" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "status" integer NOT NULL DEFAULT 1,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_model_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sys_agent_model_key" UNIQUE ("key")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_model_provider"
      ON "sys_agent_model" ("provider_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_tool" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "key" character varying(64) NOT NULL,
        "name" character varying(64) NOT NULL,
        "description" text NOT NULL,
        "input_schema" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "output_schema" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "kind" character varying(16) NOT NULL DEFAULT 'read',
        "permission_code" character varying(64),
        "enabled" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_tool_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sys_agent_tool_key" UNIQUE ("key")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_agent_definition" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "key" character varying(64) NOT NULL,
        "name" character varying(64) NOT NULL,
        "description" text NOT NULL,
        "system_prompt" text NOT NULL,
        "model" character varying(64) NOT NULL,
        "fallback_model" character varying(64),
        "tool_keys" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "routing_keywords" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "knowledge_domains" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "permission_scope" character varying(255) NOT NULL DEFAULT 'all',
        "max_steps" integer NOT NULL DEFAULT 5,
        "timeout_ms" integer NOT NULL DEFAULT 20000,
        "token_budget" integer NOT NULL DEFAULT 8000,
        "version" integer NOT NULL DEFAULT 1,
        "status" character varying(16) NOT NULL DEFAULT 'draft',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_agent_definition_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sys_agent_definition_key_version" UNIQUE ("key", "version")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_agent_definition_status"
      ON "sys_agent_definition" ("status", "key")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sys_metric_definition" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "key" character varying(64) NOT NULL,
        "name" character varying(64) NOT NULL,
        "synonyms" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "expression" text NOT NULL,
        "source_table" character varying(64) NOT NULL,
        "dimensions" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "time_field" character varying(64) NOT NULL,
        "unit" character varying(16) NOT NULL DEFAULT '',
        "scope_tag" character varying(16) NOT NULL DEFAULT 'none',
        "status" integer NOT NULL DEFAULT 1,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sys_metric_definition_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sys_metric_definition_key" UNIQUE ("key")
      )
    `);

    await queryRunner.query(`
      INSERT INTO "sys_agent_model_provider"
        ("id", "code", "name", "base_url", "api_key_cipher", "timeout_ms",
         "max_retries", "enabled")
      VALUES
        ('44444444-4444-4444-8444-444444444401', 'primary',
         '内部网关', 'https://api.openai.com/v1', NULL, 20000, 1, true),
        ('44444444-4444-4444-8444-444444444402', 'backup',
         '备用网关', 'https://api.openai.com/v1', NULL, 20000, 1, true)
      ON CONFLICT ("code") DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "sys_agent_model"
        ("id", "key", "provider_id", "model_id", "context_window", "max_output",
         "price_in", "price_out", "capabilities", "status")
      VALUES
        ('44444444-4444-4444-8444-444444444411', 'router-mini',
         '44444444-4444-4444-8444-444444444401', 'gpt-4.1-mini', 32768, 512,
         0.70, 2.80, '{"toolCall":true,"structuredOutput":true}'::jsonb, 1),
        ('44444444-4444-4444-8444-444444444412', 'standard-chat',
         '44444444-4444-4444-8444-444444444401', 'gpt-4.1', 32768, 2048,
         8.00, 24.00, '{"toolCall":true,"structuredOutput":true}'::jsonb, 1),
        ('44444444-4444-4444-8444-444444444413', 'backup-chat',
         '44444444-4444-4444-8444-444444444402', 'gpt-4.1', 32768, 2048,
         8.00, 24.00, '{"toolCall":true,"structuredOutput":true}'::jsonb, 1),
        ('44444444-4444-4444-8444-444444444414', 'strong-chat',
         '44444444-4444-4444-8444-444444444401', 'gpt-4.1', 65536, 4096,
         8.00, 24.00, '{"toolCall":true,"structuredOutput":true}'::jsonb, 1)
      ON CONFLICT ("key") DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "sys_agent_tool"
        ("key", "name", "description", "input_schema", "output_schema", "kind",
         "permission_code", "enabled")
      VALUES
        ('search_metrics', '搜索指标',
         '把自然语言问题映射到候选指标。问题里提到指标、趋势、环比、同比、排名、分组对比时先调用；不要用它取数。',
         '{"type":"object","properties":{"question":{"type":"string"}},"required":["question"]}'::jsonb,
         '{"type":"object","properties":{"candidates":{"type":"array"}}}'::jsonb,
         'read', NULL, true),
        ('describe_metric', '查看指标口径',
         '返回指标的口径、可用维度、时间字段与单位。已经知道指标 key、但不确定口径或多轮里要解释口径时使用；取数请用 query_metric。',
         '{"type":"object","properties":{"key":{"type":"string"}},"required":["key"]}'::jsonb,
         '{"type":"object","properties":{"key":{"type":"string"},"expression":{"type":"string"}}}'::jsonb,
         'read', NULL, true),
        ('query_metric', '查询指标数值',
         '按指标、时间范围、维度取数。所有数值必须来自这里；不要拿历史片段或示例数字回答。',
         '{"type":"object","properties":{"key":{"type":"string"},"from":{"type":"string"},"to":{"type":"string"},"dimension":{"type":"string"}}}'::jsonb,
         '{"type":"object","properties":{"value":{"type":"number"},"rows":{"type":"array"}}}'::jsonb,
         'read', NULL, true),
        ('render_chart', '生成图表描述',
         '把已取到的数据转成极简图表描述。需要趋势用 line、对比用 bar、占比用 pie；不要产出 ECharts option。',
         '{"type":"object","properties":{"markType":{"type":"string"},"dimension":{"type":"string"},"measures":{"type":"array"}}}'::jsonb,
         '{"type":"object","properties":{"markType":{"type":"string"}}}'::jsonb,
         'read', NULL, true),
        ('clarify', '反问补充信息',
         '缺少指标或时间范围时反问一次。一次运行最多反问一次；能按默认口径回答时不要反问。',
         '{"type":"object","properties":{"question":{"type":"string"}},"required":["question"]}'::jsonb,
         '{"type":"object","properties":{"question":{"type":"string"}}}'::jsonb,
         'interactive', NULL, true)
      ON CONFLICT ("key") DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "sys_agent_definition"
        ("id", "key", "name", "description", "system_prompt", "model",
         "fallback_model", "tool_keys", "routing_keywords", "knowledge_domains",
         "permission_scope", "max_steps", "timeout_ms", "token_budget",
         "version", "status")
      VALUES
        ('55555555-5555-4555-8555-555555555501', 'statistics', '统计助手',
         '回答指标、趋势、环比、同比、分组对比类问题；不回答制度、流程、政策解释。',
         '你是统计助手，只回答指标类问题。数字只能来自工具返回结果，禁止引用示例或历史片段里的数字；缺少必要槽位时最多反问一次；工具失败时只说明没查到或暂不可用，不解释内部原因。',
         'standard-chat', 'backup-chat',
         '["search_metrics","describe_metric","query_metric","render_chart","clarify"]'::jsonb,
         '["指标","趋势","环比","同比","增长","排名","分组","新增用户","登录","操作次数","多少"]'::jsonb,
         '[]'::jsonb, 'role:admin,role:analyst', 5, 20000, 8000, 2, 'published'),
        ('55555555-5555-4555-8555-555555555502', 'statistics', '统计助手',
         '回答指标、趋势、环比、同比、分组对比类问题；不回答制度、流程、政策解释。',
         '你是统计助手，只回答指标类问题。数字只能来自工具返回结果，禁止引用示例或历史片段里的数字。',
         'standard-chat', NULL,
         '["search_metrics","query_metric"]'::jsonb,
         '["指标","趋势"]'::jsonb, '[]'::jsonb, 'all', 3, 15000, 8000, 1, 'draft'),
        ('55555555-5555-4555-8555-555555555503', 'report-draft', '报表助手（演示）',
         '尚未发布的演示定义，只用于配置列表展示。',
         '你是报表助手，尚未发布。', 'strong-chat', NULL, '[]'::jsonb,
         '[]'::jsonb, '[]'::jsonb, 'all', 2, 10000, 8000, 1, 'draft')
      ON CONFLICT ("key", "version") DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "sys_metric_definition"
        ("key", "name", "synonyms", "expression", "source_table", "dimensions",
         "time_field", "unit", "scope_tag", "status")
      VALUES
        ('new_users', '新增用户数',
         '["新增用户","新用户","注册数","新增账号"]'::jsonb,
         'COUNT(*)', 'sys_user', '["dept_id","username"]'::jsonb,
         'create_time', '人', 'user', 1),
        ('total_users', '用户总数',
         '["用户数","总人数","账号总数"]'::jsonb,
         'COUNT(*)', 'sys_user', '["dept_id","username"]'::jsonb,
         'create_time', '人', 'user', 1),
        ('logins', '登录次数',
         '["登录","登录量","登录次数"]'::jsonb,
         'COUNT(*)', 'sys_login_log', '["username","dept_id"]'::jsonb,
         'login_time', '次', 'log', 1),
        ('failed_logins', '登录失败次数',
         '["登录失败","失败登录","密码错误"]'::jsonb,
         'COUNT(*) FILTER (WHERE status = 0)', 'sys_login_log',
         '["username","dept_id"]'::jsonb, 'login_time', '次', 'log', 1),
        ('operations', '操作次数',
         '["操作","操作量","操作次数","日志数"]'::jsonb,
         'COUNT(*)', 'sys_log', '["username","dept_id"]'::jsonb,
         'create_time', '次', 'log', 1)
      ON CONFLICT ("key") DO NOTHING
    `);
  }
}
