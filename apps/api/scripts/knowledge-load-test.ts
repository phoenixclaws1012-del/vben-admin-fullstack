/**
 * 知识库检索压测。
 *
 * 按固定并发打 `POST /api/agent/knowledge/search`，统计延迟分位与错误率。
 * 用的是 golden set 里的真实问题轮转，不是同一句重复打——重复问句会命中
 * 同样的向量，缓存效应会让数字虚高。
 *
 * 用法：
 *   pnpm -F @vben/api knowledge:load-test
 *   pnpm -F @vben/api knowledge:load-test -- --total 120 --concurrency 8
 *   pnpm -F @vben/api knowledge:load-test -- --total 300 --sweep 5,10,20,50
 *
 * 门槛默认 P95 ≤ 800ms（与 P2 验收口径一致），超过时退出码 1。
 */
// oxlint-disable unicorn/prefer-module -- 脚本以 tsx 直接运行，沿用 CommonJS 的 __dirname
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import 'dotenv/config';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:5320';
const REPORT_DIR = resolve(__dirname, '../../../docs/reports');
const GOLDEN = resolve(
  __dirname,
  '../test/fixtures/knowledge-eval/golden-set.json',
);

/** 命令行参数 */
interface Options {
  concurrency: number;
  gapSeconds: number;
  gate: number;
  sweep: number[];
  total: number;
  warmup: number;
}

/**
 * 解析 `--key value` 形式的参数。
 */
function parseArgs(): Options {
  const args = process.argv.slice(2);
  const read = (key: string, fallback: number) => {
    const index = args.indexOf(`--${key}`);
    if (index === -1) return fallback;
    const value = Number(args[index + 1]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  };
  const sweepIndex = args.indexOf('--sweep');
  const sweep =
    sweepIndex === -1
      ? []
      : String(args[sweepIndex + 1] ?? '')
          .split(',')
          .map(Number)
          .filter((item) => Number.isFinite(item) && item > 0);
  return {
    concurrency: read('concurrency', 5),
    gapSeconds: read('gap', 0),
    gate: read('gate', 800),
    sweep,
    total: read('total', 60),
    warmup: read('warmup', 3),
  };
}

/**
 * 输出一行进度。
 *
 * @param message 文案
 */
function log(message: string) {
  process.stdout.write(`${message}\n`);
}

/**
 * 登录拿 token。
 */
async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    body: JSON.stringify({
      password: process.env.EVAL_PASSWORD ?? '123456',
      username: process.env.EVAL_USERNAME ?? 'admin',
    }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  const body = (await res.json()) as { data?: { accessToken?: string } };
  const token = body.data?.accessToken;
  if (!token) throw new Error('登录失败，检查 admin 密码');
  return token;
}

/**
 * 取分位数（线性插值，与 Prometheus histogram_quantile 口径接近）。
 *
 * @param sorted 升序延迟
 * @param ratio 分位
 */
function percentile(sorted: number[], ratio: number) {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * ratio;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

/**
 * 打一次检索。
 *
 * @param token 访问令牌
 * @param question 问题
 */
async function hit(token: string, question: string) {
  const started = performance.now();
  const res = await fetch(`${BASE}/api/agent/knowledge/search`, {
    body: JSON.stringify({ query: question, topK: 5 }),
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    method: 'POST',
  });
  const text = await res.text();
  const cost = performance.now() - started;
  if (!res.ok) {
    return { cost, ok: false, reason: `${res.status} ${text.slice(0, 80)}` };
  }
  const body = JSON.parse(text) as { data?: { items?: unknown[] } };
  const items = body.data?.items?.length ?? 0;
  return { cost, ok: items > 0, reason: items > 0 ? '' : '空召回' };
}

/** 单档压测结果 */
interface Stage {
  concurrency: number;
  errors: number;
  failures: string[];
  p50: number;
  p95: number;
  p99: number;
  qps: number;
  samples: number;
  slowest: number;
  wallSeconds: number;
}

/**
 * 跑一档并发。
 *
 * @param token 访问令牌
 * @param questions 问题池
 * @param total 请求总数
 * @param concurrency 并发数
 */
async function runStage(
  token: string,
  questions: string[],
  total: number,
  concurrency: number,
): Promise<Stage> {
  const costs: number[] = [];
  const failures: string[] = [];
  let cursor = 0;
  const startedAt = performance.now();

  /**
   * 单个并发 worker：按游标领任务，直到打满 total 次。
   */
  const worker = async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= total) return;
      const question = questions[index % questions.length];
      const result = await hit(token, question);
      if (result.ok) costs.push(result.cost);
      else failures.push(`${question} → ${result.reason}`);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const wall = (performance.now() - startedAt) / 1000;
  const sorted = costs.toSorted((a, b) => a - b);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    concurrency,
    errors: failures.length,
    failures,
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    p99: round(percentile(sorted, 0.99)),
    qps: round(costs.length / Math.max(wall, 0.001)),
    samples: costs.length,
    slowest: round(sorted.at(-1) ?? 0),
    wallSeconds: round(wall),
  };
}

/** 主流程 */
async function main() {
  const options = parseArgs();
  const golden = JSON.parse(await readFile(GOLDEN, 'utf8')) as {
    cases: { negative?: boolean; question: string }[];
  };
  const questions = golden.cases
    .filter((item) => !item.negative)
    .map((item) => item.question);
  if (questions.length === 0) throw new Error('golden set 里没有正例');

  const token = await login();
  for (let i = 0; i < options.warmup; i += 1) {
    await hit(token, questions[i % questions.length]);
  }

  // 没给 --sweep 就只压一档；给了就从小到大滚一轮，观测拐点。
  const levels =
    options.sweep.length > 0 ? options.sweep : [options.concurrency];
  const stages: Stage[] = [];
  for (const [index, level] of levels.entries()) {
    // 外部 embedding 有分钟级配额，档与档之间留间隔，避免上一档把配额打空后
    // 下一档测到的是「限流后的延迟」而不是并发能力。
    if (index > 0 && options.gapSeconds > 0) {
      await new Promise((done) => {
        setTimeout(done, options.gapSeconds * 1000);
      });
    }
    const stage = await runStage(token, questions, options.total, level);
    stages.push(stage);
    log(
      `并发 ${level}：${stage.samples} 次 / ${stage.wallSeconds}s · ` +
        `QPS ${stage.qps} · P50 ${stage.p50}ms · P95 ${stage.p95}ms · ` +
        `P99 ${stage.p99}ms · 最慢 ${stage.slowest}ms · 错误 ${stage.errors}`,
    );
  }

  const official =
    stages.find((stage) => stage.concurrency === options.concurrency) ??
    stages[0];
  const passed = official.p95 <= options.gate && official.errors === 0;

  const rows = [
    '# 知识库检索压测',
    '',
    `生成时间：${new Date().toISOString()}`,
    '',
    '压测对象：`POST /api/agent/knowledge/search`，每次都要过一次外部 embedding（Qwen3-Embedding-0.6B）+ 向量召回 + 字面召回 + RRF + ACL 过滤。',
    '',
    `问题池取自 golden set 的 ${questions.length} 条正例，按游标轮转，避免同一问句重复命中同一向量。`,
    '',
    '| 并发 | 样本 | 吞吐 req/s | P50 | P95 | P99 | 最慢 | 错误 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...stages.map(
      (stage) =>
        `| ${stage.concurrency} | ${stage.samples} | ${stage.qps} | ${stage.p50} ms | ${stage.p95} ms | ${stage.p99} ms | ${stage.slowest} ms | ${stage.errors} |`,
    ),
    '',
    `验收口径：并发 ${official.concurrency} 下 P95 ≤ ${options.gate} ms 且错误为 0 → ${
      passed ? '通过' : '不通过'
    }。`,
    '',
  ];
  await mkdir(REPORT_DIR, { recursive: true });
  await writeFile(
    join(REPORT_DIR, 'knowledge-load-test.json'),
    `${JSON.stringify({ gate: options.gate, generatedAt: new Date().toISOString(), passed, stages }, null, 2)}\n`,
  );
  await writeFile(join(REPORT_DIR, 'knowledge-load-test.md'), rows.join('\n'));
  log(`报告：${join(REPORT_DIR, 'knowledge-load-test.md')}`);
  if (!passed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.stack : String(error)}\n`,
  );
  process.exitCode = 1;
});
