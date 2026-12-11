import { DataSource } from 'typeorm';

import { AgentDefinitionEntity } from '../src/modules/agent-core/entities/agent-definition.entity';
import { AgentModelEntity } from '../src/modules/agent-core/entities/agent-model.entity';
import { AgentRunEntity } from '../src/modules/agent-core/entities/agent-run.entity';
import { AgentToolEntity } from '../src/modules/agent-core/entities/agent-tool.entity';
import { KnowledgeChunkEntity } from '../src/modules/knowledge/entities/knowledge-chunk.entity';
import { KnowledgeDocumentEntity } from '../src/modules/knowledge/entities/knowledge-document.entity';

/**
 * Agent 数据完整性巡检（只读，绝不自动修复）。
 *
 * 检查项：
 *  1. 孤儿模型引用：定义的主模型 / 兜底模型 key 在 `sys_agent_model` 中不存在。
 *  2. 孤儿工具引用：定义 `tool_keys` 中的工具 key 在 `sys_agent_tool` 中不存在。
 *  3. 孤儿分片：`kb_chunk.document_id` 在 `kb_document` 中无对应行。
 *  4. 重复版本：同一 key + version 出现多行。
 *  5. 多已发布版本：同一 key 存在 >1 个 `published` 版本。
 *  6. 悬挂运行：`sys_agent_run` 状态为 `running` 且创建时间超过阈值（默认 30 分钟）。
 *
 * 用法：
 *   pnpm -F @vben/api agent:integrity-check
 *   pnpm -F @vben/api agent:integrity-check -- --json
 *   pnpm -F @vben/api agent:integrity-check -- --stale-minutes 60
 *
 * 退出码：存在错误项（孤儿 / 重复版本 / 多已发布 / 悬挂运行）时为 1，否则为 0；
 * 软删文档残留分片只记 warning，不影响退出码。连接参数读取 `apps/api/.env`
 * 与现有 TypeORM 默认值，不硬编码密码。
 */
// oxlint-disable unicorn/prefer-module -- 脚本以 tsx 直接运行，沿用 CommonJS 的 __dirname
import 'dotenv/config';

/** 悬挂运行阈值（分钟） */
const DEFAULT_STALE_MINUTES = 30;

/** 巡检结果条目 */
interface CheckItem {
  /** 定位标识：定义 key、模型 key、分片 id 等 */
  id: string;
  /** 明细说明 */
  detail: string;
}

/** 单项检查结果 */
interface CheckResult {
  items: CheckItem[];
  /** 是否为错误项（影响退出码）；false 表示仅警告 */
  error: boolean;
}

/** 命令行参数 */
interface Options {
  json: boolean;
  staleMinutes: number;
}

/** 解析 `--key value` 与布尔开关 */
function parseArgs(): Options {
  const args = process.argv.slice(2);
  const read = (key: string, fallback: string) => {
    const index = args.indexOf(`--${key}`);
    return index === -1 ? fallback : String(args[index + 1] ?? fallback);
  };
  return {
    json: args.includes('--json'),
    staleMinutes: Number(read('stale-minutes', String(DEFAULT_STALE_MINUTES))),
  };
}

/** 主流程 */
async function main() {
  const options = parseArgs();

  const dataSource = new DataSource({
    database: process.env.DB_NAME ?? 'vben_admin',
    entities: [
      AgentDefinitionEntity,
      AgentModelEntity,
      AgentToolEntity,
      AgentRunEntity,
      KnowledgeChunkEntity,
      KnowledgeDocumentEntity,
    ],
    host: process.env.DB_HOST ?? '127.0.0.1',
    password: process.env.DB_PASSWORD ?? 'vben123456',
    port: Number(process.env.DB_PORT ?? 55_432),
    synchronize: false,
    type: 'postgres',
    username: process.env.DB_USER ?? 'vben',
  });
  await dataSource.initialize();

  try {
    const checks = await runChecks(dataSource, options.staleMinutes);
    const errorCount = checks.reduce(
      (sum, check) => sum + (check.error ? check.items.length : 0),
      0,
    );
    const warningCount = checks.reduce(
      (sum, check) => sum + (check.error ? 0 : check.items.length),
      0,
    );

    if (options.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            checks: Object.fromEntries(
              checks.map((check, index) => [
                checkName(index),
                { error: check.error, items: check.items },
              ]),
            ),
            generatedAt: new Date().toISOString(),
            summary: { errorCount, passed: errorCount === 0, warningCount },
          },
          null,
          2,
        )}\n`,
      );
    } else {
      printHuman(checks, errorCount, warningCount);
    }

    if (errorCount > 0) process.exitCode = 1;
  } finally {
    await dataSource.destroy();
  }
}

/** 各检查项的稳定键名 */
function checkName(index: number): string {
  return [
    'orphanModelReferences',
    'orphanToolReferences',
    'orphanChunks',
    'softDeletedDocumentChunks',
    'duplicateVersions',
    'multiplePublished',
    'staleRuns',
  ][index];
}

/** 顺序执行全部检查 */
async function runChecks(
  dataSource: DataSource,
  staleMinutes: number,
): Promise<CheckResult[]> {
  const definitions = await dataSource.query<
    Array<{
      fallback_model: null | string;
      id: string;
      key: string;
      model: string;
      status: string;
      tool_keys: null | string[];
      version: number;
    }>
  >(
    'SELECT id, key, version, status, model, fallback_model, tool_keys FROM sys_agent_definition',
  );

  const modelRows = await dataSource.query<Array<{ key: string }>>(
    'SELECT key FROM sys_agent_model',
  );
  const modelKeys = new Set(modelRows.map((row) => row.key));
  const toolRows = await dataSource.query<Array<{ key: string }>>(
    'SELECT key FROM sys_agent_tool',
  );
  const toolKeys = new Set(toolRows.map((row) => row.key));

  // 1. 孤儿模型引用：主模型 / 兜底模型 key 在模型表中不存在
  const orphanModelReferences: CheckItem[] = [];
  for (const def of definitions) {
    const missingModels: string[] = [];
    if (def.model && !modelKeys.has(def.model)) missingModels.push(def.model);
    if (def.fallback_model && !modelKeys.has(def.fallback_model)) {
      missingModels.push(def.fallback_model);
    }
    if (missingModels.length > 0) {
      orphanModelReferences.push({
        detail: `缺失模型：${missingModels.join(', ')}`,
        id: `${def.key} v${def.version}`,
      });
    }
  }

  // 2. 孤儿工具引用：tool_keys 中存在工具表没有的 key
  const orphanToolReferences: CheckItem[] = [];
  for (const def of definitions) {
    const keys = def.tool_keys ?? [];
    const missingTools = keys.filter((key) => !toolKeys.has(key));
    if (missingTools.length > 0) {
      orphanToolReferences.push({
        detail: `缺失工具：${missingTools.join(', ')}`,
        id: `${def.key} v${def.version}`,
      });
    }
  }

  // 3. 孤儿分片：document_id 在文档表中无对应行（FK 级联下理论上不出现）
  const orphanChunksRows = await dataSource.query<
    Array<{ chunk_id: string; document_id: string }>
  >(
    `SELECT c.id AS chunk_id, c.document_id
       FROM kb_chunk c
       LEFT JOIN kb_document d ON d.id = c.document_id
      WHERE d.id IS NULL`,
  );
  const orphanChunks: CheckItem[] = orphanChunksRows.map((row) => ({
    detail: `分片 ${row.chunk_id} 指向不存在的文档 ${row.document_id}`,
    id: row.chunk_id,
  }));

  // 4. 软删文档残留分片：文档已软删但分片仍在（仅警告，需重建索引或清理）
  const softDeletedRows = await dataSource.query<
    Array<{ chunk_id: string; document_id: string; title: string }>
  >(
    `SELECT c.id AS chunk_id, c.document_id, d.title
       FROM kb_chunk c
       JOIN kb_document d ON d.id = c.document_id
      WHERE d.deleted_at IS NOT NULL`,
  );
  const softDeletedDocumentChunks: CheckItem[] = softDeletedRows.map((row) => ({
    detail: `文档「${row.title}」(${row.document_id}) 已软删，仍有分片 ${row.chunk_id}`,
    id: row.chunk_id,
  }));

  // 5. 重复版本：同 key + version 多行
  const duplicateRows = await dataSource.query<
    Array<{ key: string; version: number; count: string }>
  >(
    `SELECT key, version, count(*)::text AS count
       FROM sys_agent_definition
      GROUP BY key, version
     HAVING count(*) > 1`,
  );
  const duplicateVersions: CheckItem[] = duplicateRows.map((row) => ({
    detail: `出现 ${row.count} 行`,
    id: `${row.key} v${row.version}`,
  }));

  // 6. 多已发布版本：同 key >1 个 published
  const publishedRows = await dataSource.query<
    Array<{ key: string; count: string }>
  >(
    `SELECT key, count(*)::text AS count
       FROM sys_agent_definition
      WHERE status = 'published'
      GROUP BY key
     HAVING count(*) > 1`,
  );
  const multiplePublished: CheckItem[] = publishedRows.map((row) => ({
    detail: `${row.count} 个已发布版本`,
    id: row.key,
  }));

  // 7. 悬挂运行：running 且创建时间超过阈值
  const staleRows = await dataSource.query<
    Array<{
      agent_key: string;
      agent_version: number;
      created_at: string;
      id: string;
    }>
  >(
    `SELECT id, agent_key, agent_version, created_at
       FROM sys_agent_run
      WHERE status = 'running'
        AND created_at < now() - ($1 || ' minutes')::interval`,
    [String(staleMinutes)],
  );
  const staleRuns: CheckItem[] = staleRows.map((row) => ({
    detail: `${row.agent_key} v${row.agent_version}，创建于 ${row.created_at}`,
    id: row.id,
  }));

  return [
    { error: true, items: orphanModelReferences },
    { error: true, items: orphanToolReferences },
    { error: true, items: orphanChunks },
    { error: false, items: softDeletedDocumentChunks },
    { error: true, items: duplicateVersions },
    { error: true, items: multiplePublished },
    { error: true, items: staleRuns },
  ];
}

/** 人类可读输出 */
function printHuman(
  checks: CheckResult[],
  errorCount: number,
  warningCount: number,
) {
  const titles = [
    '孤儿模型引用（主模型 / 兜底模型不存在）',
    '孤儿工具引用（tool_keys 中工具不存在）',
    '孤儿分片（document_id 无对应文档）',
    '软删文档残留分片（警告）',
    '重复版本（同 key + version 多行）',
    '多已发布版本（同 key >1 个 published）',
    '悬挂运行（running 超阈值）',
  ];

  checks.forEach((check, index) => {
    process.stdout.write(`\n## ${titles[index]}\n`);
    if (check.items.length === 0) {
      process.stdout.write('  无\n');
      return;
    }
    for (const item of check.items) {
      process.stdout.write(`  - [${item.id}] ${item.detail}\n`);
    }
  });

  process.stdout.write(
    `\n汇总：错误 ${errorCount} 项，警告 ${warningCount} 项 → ${
      errorCount === 0 ? '通过' : '未通过（退出码 1）'
    }\n`,
  );
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.stack : String(error)}\n`,
  );
  process.exitCode = 1;
});
