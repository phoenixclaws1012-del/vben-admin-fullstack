/**
 * 同句向量缓存端到端验证。
 *
 * 先打一次冷请求把问句向量放进缓存，再连续打同一问句，
 * 统计热请求 P50/P95 与冷热差。外部接口调用次数在单测里断言
 * （`knowledge-embedding.service.spec.ts`：同句 10 次只 fetch 1 次），
 * 这里验证真实链路命中缓存后的延迟。
 *
 * 用法：
 *   pnpm -F @vben/api knowledge:query-cache
 *   pnpm -F @vben/api knowledge:query-cache -- --question "年假有几天？" --times 20
 *
 * 门槛：热请求 P95 < 50ms，超过时退出码 1。
 */
// oxlint-disable unicorn/prefer-module -- 脚本以 tsx 直接运行，沿用 CommonJS 的 __dirname
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import 'dotenv/config';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:5320';
const REPORT_DIR = resolve(__dirname, '../../../docs/reports');
const GATE_MS = 50;

/** 命令行参数 */
interface Options {
  /** 问句 */
  question: string;
  /** 热请求次数 */
  times: number;
}

/**
 * 解析 `--key value` 参数。
 */
function parseArgs(): Options {
  const args = process.argv.slice(2);
  const read = (key: string, fallback: string) => {
    const index = args.indexOf(`--${key}`);
    return index === -1 ? fallback : String(args[index + 1] ?? fallback);
  };
  const times = Number(read('times', '10'));
  return {
    question: read('question', '一线城市出差住宿标准是多少？'),
    times: Number.isFinite(times) && times > 0 ? times : 10,
  };
}

/**
 * 输出进度。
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
 * 打一次检索，返回耗时与命中数。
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
  if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 120)}`);
  const body = JSON.parse(text) as { data?: { items?: unknown[] } };
  return { cost, items: body.data?.items?.length ?? 0 };
}

/**
 * 取分位数（线性插值）。
 *
 * @param sorted 升序数组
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

/** 主流程 */
async function main() {
  const options = parseArgs();
  const token = await login();

  const cold = await hit(token, options.question);
  log(`冷请求：${cold.cost.toFixed(1)}ms，命中 ${cold.items} 条`);

  const samples: number[] = [];
  for (let index = 0; index < options.times; index += 1) {
    const result = await hit(token, options.question);
    samples.push(result.cost);
    log(
      `热请求 ${index + 1}/${options.times}：${result.cost.toFixed(1)}ms，命中 ${result.items} 条`,
    );
  }

  const sorted = samples.toSorted((a, b) => a - b);
  const round = (value: number) => Math.round(value * 10) / 10;
  const p50 = round(percentile(sorted, 0.5));
  const p95 = round(percentile(sorted, 0.95));
  const max = round(sorted.at(-1) ?? 0);
  const min = round(sorted[0] ?? 0);
  const passed = p95 < GATE_MS;

  const rows = [
    '# 同句向量缓存验证',
    '',
    `生成时间：${new Date().toISOString()}`,
    '',
    '验证对象：`POST /api/agent/knowledge/search`，同一问句先冷启动一次，再连续请求。',
    '',
    `问句：${options.question}`,
    '',
    '| 请求 | 延迟 |',
    '| --- | --- |',
    `| 冷请求（缓存未命中） | ${round(cold.cost)} ms |`,
    `| 热请求 P50（${options.times} 次） | ${p50} ms |`,
    `| 热请求 P95 | ${p95} ms |`,
    `| 热请求最快 / 最慢 | ${min} ms / ${max} ms |`,
    '',
    `验收口径：热请求 P95 < ${GATE_MS} ms → **${passed ? '通过' : '不通过'}**。`,
    '',
    '外部接口调用次数由单测断言：`knowledge-embedding.service.spec.ts` 里同一问句 10 种写法连续调用，`fetch` 只发生 1 次；文档重建后缓存清空，再查一次会重新调用。',
    '',
  ];
  await mkdir(REPORT_DIR, { recursive: true });
  await writeFile(
    join(REPORT_DIR, 'knowledge-query-cache.json'),
    `${JSON.stringify(
      {
        coldMs: round(cold.cost),
        gateMs: GATE_MS,
        generatedAt: new Date().toISOString(),
        hotMs: samples.map((value) => round(value)),
        passed,
        p50,
        p95,
        question: options.question,
        times: options.times,
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(REPORT_DIR, 'knowledge-query-cache.md'),
    rows.join('\n'),
  );
  log(`报告：${join(REPORT_DIR, 'knowledge-query-cache.md')}`);
  if (!passed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.stack : String(error)}\n`,
  );
  process.exitCode = 1;
});
