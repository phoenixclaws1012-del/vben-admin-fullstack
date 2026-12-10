import type { AuthUser } from '../src/common/current-user.decorator';
import type { KnowledgeSearchHit } from '../src/modules/knowledge/knowledge-search.service';

/**
 * 知识库召回评测。
 *
 * 用固定语料 + 固定问题跑真实检索服务，输出 Recall@1/@3/@5、MRR、
 * 空召回准确率和 ACL 越权检查，结果写入 `docs/reports/knowledge-recall-eval.md`。
 *
 * 用法：
 *   pnpm -F @vben/api exec tsx scripts/knowledge-recall-eval.ts
 *   pnpm -F @vben/api exec tsx scripts/knowledge-recall-eval.ts --keep
 *
 * `--keep` 表示评测结束后保留语料文档，默认会清理，避免污染本地知识库。
 */
// oxlint-disable unicorn/prefer-module -- 脚本以 tsx 直接运行，沿用 CommonJS 的 __dirname
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

import { AgentModelProviderEntity } from '../src/modules/agent-core/entities/agent-model-provider.entity';
import { AgentModelEntity } from '../src/modules/agent-core/entities/agent-model.entity';
import { DataScopeService } from '../src/modules/data-scope/data-scope.service';
import { DeptEntity } from '../src/modules/depts/dept.entity';
import { FileStorageService } from '../src/modules/files/file-storage.service';
import { FileEntity } from '../src/modules/files/file.entity';
import { FilesService } from '../src/modules/files/files.service';
import { KnowledgeChunkEntity } from '../src/modules/knowledge/entities/knowledge-chunk.entity';
import { KnowledgeDocumentEntity } from '../src/modules/knowledge/entities/knowledge-document.entity';
import { KnowledgeIngestTaskEntity } from '../src/modules/knowledge/entities/knowledge-ingest-task.entity';
import { KnowledgeAclService } from '../src/modules/knowledge/knowledge-acl.service';
import { KnowledgeChunkingService } from '../src/modules/knowledge/knowledge-chunking.service';
import { KnowledgeEmbeddingService } from '../src/modules/knowledge/knowledge-embedding.service';
import { KnowledgeIngestService } from '../src/modules/knowledge/knowledge-ingest.service';
import { KnowledgeParserService } from '../src/modules/knowledge/knowledge-parser.service';
import {
  KnowledgeSearchService,
  resolveMinVectorScore,
} from '../src/modules/knowledge/knowledge-search.service';
import { KnowledgeService } from '../src/modules/knowledge/knowledge.service';
import { RoleEntity } from '../src/modules/roles/role.entity';

import 'dotenv/config';
import 'reflect-metadata';

/** 评测用例 */
interface EvalCase {
  /** 关键片段，命中切片必须都包含 */
  contains?: string[];
  /** 期望文档标题 */
  doc?: string;
  /** 等价文档，命中任意一篇都算对（同一事实在多份资料里都写了） */
  docsAlsoAccept?: string[];
  /** 用例 ID */
  id: string;
  /** 是否应当空召回 */
  negative?: boolean;
  /** 检索问题 */
  question: string;
}

/** 评测集 */
interface GoldenSet {
  /** ACL 用例 */
  acl: {
    aclScope: string;
    doc: string;
    hiddenUser: string;
    question: string;
    visibleUser: string;
  };
  /** 用例列表 */
  cases: EvalCase[];
}

/** 单用例结果 */
interface CaseResult {
  hitRank: number;
  id: string;
  negative: boolean;
  passed: boolean;
  question: string;
  topDocs: string[];
}

const FIXTURE_DIR = resolve(__dirname, '../test/fixtures/knowledge-eval');
const DOC_DIR = join(FIXTURE_DIR, 'docs');
const ADMIN_USERNAME = 'admin';
const MAX_TOPK = 5;
const REPORT_DIR = resolve(__dirname, '../../../docs/reports');

/**
 * 输出评测进度。
 *
 * @param message 文案
 */
function log(message: string) {
  process.stdout.write(`${message}\n`);
}

/**
 * 读取用户为评测用的登录身份。
 *
 * @param dataSource 数据源
 * @param username 用户名
 */
async function loadUser(
  dataSource: DataSource,
  username: string,
): Promise<AuthUser> {
  const rows = await dataSource.query(
    `SELECT id, username, name, dept_id AS "deptId", roles
     FROM "sys_user" WHERE username = $1 LIMIT 1`,
    [username],
  );
  const row = rows[0];
  if (!row) throw new Error(`评测用户不存在：${username}`);
  return {
    deptId: row.deptId ?? null,
    id: row.id,
    name: row.name,
    roles: Array.isArray(row.roles) ? row.roles.map(String) : [],
    username: row.username,
  };
}

/**
 * 等文档进入终态。
 *
 * @param dataSource 数据源
 * @param id 文档 ID
 * @param timeoutMs 超时时间
 */
async function waitReady(
  dataSource: DataSource,
  id: string,
  timeoutMs: number,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await dataSource.query(
      `SELECT status FROM "kb_document" WHERE id = $1 LIMIT 1`,
      [id],
    );
    const status = rows[0]?.status;
    if (status === 'ready') return;
    if (status === 'failed') {
      const tasks = await dataSource.query(
        `SELECT error FROM "kb_ingest_task" WHERE document_id = $1
         ORDER BY id DESC LIMIT 1`,
        [id],
      );
      throw new Error(`文档 ${id} 摄取失败：${tasks[0]?.error ?? '未知原因'}`);
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error(`文档 ${id} 解析超时`);
}

/**
 * 上传一篇语料；同标题已就绪时直接复用。
 *
 * @param services 评测依赖
 * @param file 文件名
 * @param title 标题
 * @param aclScope 可见范围
 */
async function seedDocument(
  services: {
    dataSource: DataSource;
    ingest: KnowledgeIngestService;
    knowledge: KnowledgeService;
    user: AuthUser;
  },
  file: string,
  title: string,
  aclScope = 'all',
) {
  const { dataSource, knowledge, user } = services;
  const existing = await dataSource.query(
    `SELECT id, status FROM "kb_document"
     WHERE title = $1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`,
    [title],
  );
  if (existing[0]?.status === 'ready') return existing[0].id as string;

  const buffer = await readFile(join(DOC_DIR, file));
  const created = await knowledge.upload(
    {
      buffer,
      mimetype: 'text/markdown',
      originalname: file,
      size: buffer.byteLength,
    } as Express.Multer.File,
    user,
    { aclScope, title },
  );
  await waitReady(dataSource, created.id, 180_000);
  return created.id;
}

/**
 * 清理评测语料。
 *
 * @param dataSource 数据源
 * @param files 文件服务
 * @param ids 文档 ID
 */
async function purge(
  dataSource: DataSource,
  files: FilesService,
  ids: string[],
) {
  for (const id of ids) {
    const rows = await dataSource.query(
      `SELECT file_id AS "fileId" FROM "kb_document" WHERE id = $1`,
      [id],
    );
    const fileId = rows[0]?.fileId;
    await dataSource.query(`DELETE FROM "kb_document" WHERE id = $1`, [id]);
    if (fileId) {
      await files.adjustReference(fileId, -1).catch(() => undefined);
    }
  }
}

/**
 * 判断切片是否命中用例期望。
 *
 * @param hit 切片
 * @param item 用例
 */
function isHit(hit: KnowledgeSearchHit, item: EvalCase) {
  if (!item.doc) return false;
  const accept = new Set([item.doc, ...(item.docsAlsoAccept ?? [])]);
  if (!accept.has(hit.docTitle)) return false;
  return (item.contains ?? []).every((text) => hit.content.includes(text));
}

/** 主流程 */
async function main() {
  const keep = process.argv.includes('--keep');
  const golden = JSON.parse(
    await readFile(join(FIXTURE_DIR, 'golden-set.json'), 'utf8'),
  ) as GoldenSet;

  const { dataSource, files, ingest, knowledge, search, shutdown } =
    await createContext();
  const admin = await loadUser(dataSource, ADMIN_USERNAME);
  const services = { dataSource, ingest, knowledge, user: admin };

  const seeded: string[] = [];
  try {
    const entries = await readdir(DOC_DIR);
    const docFiles = entries.filter((file) => file.endsWith('.md'));
    const corpus = docFiles.filter((file) => !file.startsWith('跨部门-'));
    log(`语料 ${corpus.length} 篇，用例 ${golden.cases.length} 条`);

    for (const file of corpus) {
      const title = basename(file, '.md');
      seeded.push(await seedDocument(services, file, title));
    }
    const aclDocId = await seedDocument(
      services,
      golden.acl.doc,
      basename(golden.acl.doc, '.md'),
      golden.acl.aclScope,
    );
    seeded.push(aclDocId);

    const results: CaseResult[] = [];
    for (const item of golden.cases) {
      const hits = await search.search(
        { query: item.question, topK: MAX_TOPK },
        admin,
      );
      if (item.negative) {
        results.push({
          hitRank: 0,
          id: item.id,
          negative: true,
          passed: hits.length === 0,
          question: item.question,
          topDocs: hits.map((hit) => hit.docTitle),
        });
        continue;
      }
      const index = hits.findIndex((hit) => isHit(hit, item));
      results.push({
        hitRank: index + 1,
        id: item.id,
        negative: false,
        passed: index !== -1,
        question: item.question,
        topDocs: hits.map((hit) => hit.docTitle),
      });
    }

    const positives = results.filter((item) => !item.negative);
    const negatives = results.filter((item) => item.negative);
    const rate = (limit: number) =>
      positives.filter((item) => item.hitRank > 0 && item.hitRank <= limit)
        .length / Math.max(1, positives.length);
    const mrr =
      positives.reduce(
        (sum, item) => sum + (item.hitRank > 0 ? 1 / item.hitRank : 0),
        0,
      ) / Math.max(1, positives.length);
    const negativeAccuracy =
      negatives.filter((item) => item.passed).length /
      Math.max(1, negatives.length);

    // ACL：可见用户命中、越权用户零命中
    const aclQuestion = golden.acl.question;
    const visibleHits = await search.search(
      { query: aclQuestion, topK: 5 },
      admin,
    );
    const hiddenUser = await loadUser(dataSource, golden.acl.hiddenUser);
    const hiddenHits = await search.search(
      { query: aclQuestion, topK: 5 },
      hiddenUser,
    );
    const aclPassed =
      visibleHits.some((hit) => hit.content.includes('186')) &&
      hiddenHits.length === 0;

    const metrics = {
      cases: golden.cases.length,
      generatedAt: new Date().toISOString(),
      minVectorScore: resolveMinVectorScore(),
      mrr: Number(mrr.toFixed(4)),
      negativeAccuracy: Number(negativeAccuracy.toFixed(4)),
      recallAt1: Number(rate(1).toFixed(4)),
      recallAt3: Number(rate(3).toFixed(4)),
      recallAt5: Number(rate(MAX_TOPK).toFixed(4)),
      results,
      aclHiddenHits: hiddenHits.length,
      aclPassed,
      aclVisibleHits: visibleHits.length,
    };

    await mkdir(REPORT_DIR, { recursive: true });
    await writeFile(
      join(REPORT_DIR, 'knowledge-recall-eval.json'),
      `${JSON.stringify(metrics, null, 2)}\n`,
    );
    await writeFile(
      join(REPORT_DIR, 'knowledge-recall-eval.md'),
      renderMarkdown(metrics),
    );

    log(
      `Recall@1 ${(metrics.recallAt1 * 100).toFixed(1)}% · ` +
        `Recall@3 ${(metrics.recallAt3 * 100).toFixed(1)}% · ` +
        `Recall@5 ${(metrics.recallAt5 * 100).toFixed(1)}% · ` +
        `MRR ${metrics.mrr} · 空召回 ${(metrics.negativeAccuracy * 100).toFixed(1)}% · ` +
        `ACL ${aclPassed ? '通过' : '失败'}`,
    );
    for (const item of results.filter((row) => !row.passed)) {
      log(
        `未通过 ${item.id}「${item.question}」→ ${item.topDocs.join(' / ') || '空召回'}`,
      );
    }

    const gate = metrics.recallAt5 >= 0.85 && aclPassed;
    if (!gate) process.exitCode = 1;
    log(`报告：${join(REPORT_DIR, 'knowledge-recall-eval.md')}`);
  } finally {
    if (keep) {
      log(`保留 ${seeded.length} 篇评测语料`);
    } else {
      await purge(dataSource, files, seeded);
      log(`已清理 ${seeded.length} 篇评测语料`);
    }
    await shutdown();
  }
}

/**
 * 生成单条用例的排名文案。
 *
 * @param item 用例结果
 */
function caseRank(item: CaseResult) {
  if (!item.negative) return `#${item.hitRank || '-'}`;
  return item.passed ? '空召回正确' : '误召回';
}

/**
 * 生成 Markdown 报告。
 *
 * @param metrics 指标
 */
function renderMarkdown(metrics: Record<string, any>) {
  const rows: string[] = metrics.results.map((item: CaseResult) => {
    const rank = caseRank(item);
    return `| ${item.id} | ${item.question} | ${rank} | ${item.topDocs.slice(0, 3).join(' / ') || '—'} |`;
  });
  return [
    '# 知识库召回评测',
    '',
    `生成时间：${metrics.generatedAt}`,
    '',
    `阈值：向量相似度 ≥ ${metrics.minVectorScore}；RRF k=60；topK=${MAX_TOPK}`,
    '',
    '| 指标 | 结果 | 门槛 |',
    '| --- | --- | --- |',
    `| Recall@1 | ${(metrics.recallAt1 * 100).toFixed(1)}% | — |`,
    `| Recall@3 | ${(metrics.recallAt3 * 100).toFixed(1)}% | — |`,
    `| Recall@5 | ${(metrics.recallAt5 * 100).toFixed(1)}% | ≥85% |`,
    `| MRR | ${metrics.mrr} | — |`,
    `| 空召回准确率 | ${(metrics.negativeAccuracy * 100).toFixed(1)}% | 100% |`,
    `| ACL 越权 | ${metrics.aclPassed ? '通过' : '失败'}（越权命中 ${metrics.aclHiddenHits} 条） | 0 |`,
    '',
    `## 用例明细（${metrics.cases} 条）`,
    '',
    '| 用例 | 问题 | 排名 | Top3 文档 |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

void main();
/**
 * 手动装配评测用到的服务。
 *
 * 不走 Nest 容器：tsx 依赖 esbuild，不会生成 `emitDecoratorMetadata`，
 * 容器按类型注入会失败；这里按构造参数显式装配，跑的是同一份实现。
 */
async function createContext() {
  const dataSource = new DataSource({
    database: process.env.DB_NAME ?? 'vben_admin',
    entities: [
      AgentModelEntity,
      AgentModelProviderEntity,
      DeptEntity,
      FileEntity,
      KnowledgeChunkEntity,
      KnowledgeDocumentEntity,
      KnowledgeIngestTaskEntity,
      RoleEntity,
    ],
    host: process.env.DB_HOST ?? '127.0.0.1',
    password: process.env.DB_PASSWORD ?? 'vben123456',
    port: Number(process.env.DB_PORT ?? 55_432),
    synchronize: false,
    type: 'postgres',
    username: process.env.DB_USER ?? 'vben',
  });
  await dataSource.initialize();

  const config = new ConfigService(process.env);
  const storage = new FileStorageService(config);
  // 上传参数全部显式传入，这里只兜住 FilesService 的默认值读取
  const configStub = { getNumber: async () => 10 } as any;
  const files = new FilesService(
    dataSource.getRepository(FileEntity),
    storage,
    configStub,
  );
  const embedding = new KnowledgeEmbeddingService(
    dataSource.getRepository(AgentModelEntity),
    dataSource.getRepository(AgentModelProviderEntity),
    config,
  );
  const acl = new KnowledgeAclService(
    new DataScopeService(
      dataSource.getRepository(RoleEntity),
      dataSource.getRepository(DeptEntity),
    ),
  );
  const search = new KnowledgeSearchService(dataSource, acl, embedding);
  const parser = new KnowledgeParserService(storage);
  const ingest = new KnowledgeIngestService(
    dataSource.getRepository(KnowledgeDocumentEntity),
    dataSource.getRepository(KnowledgeIngestTaskEntity),
    dataSource,
    parser,
    new KnowledgeChunkingService(),
    embedding,
  );
  const knowledge = new KnowledgeService(
    dataSource.getRepository(KnowledgeDocumentEntity),
    dataSource,
    files,
    acl,
    ingest,
    parser,
  );

  return {
    dataSource,
    files,
    ingest,
    knowledge,
    search,
    shutdown: () => dataSource.destroy(),
  };
}
