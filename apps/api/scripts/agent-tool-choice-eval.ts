/**
 * 端到端工具选对率评测。
 *
 * 走真实 `POST /api/agent/chat` SSE，解析模型实际调用的首个工具，
 * 覆盖「该查数 / 该查资料 / 该反问」三类意图与少量混合边界题，
 * 输出选对率、误选分布与边界越界用例，结果写入
 * `docs/reports/agent-tool-choice-eval.md|.json`。
 *
 * 判定只看首个工具调用，不评价后续轮次与最终答案质量。
 * 每道题单独开会话，避免前一轮的工具结果影响下一题的选型。
 *
 * 用法：
 *   pnpm -F @vben/api agent:tool-choice-eval
 *   pnpm -F @vben/api agent:tool-choice-eval -- --delay 2 --timeout 180
 *   pnpm -F @vben/api agent:tool-choice-eval -- --case data-logins
 *
 * 门槛：计分用例（不含混合边界题）严格选对率 ≥ 85%，且边界题不出现
 * 「知识库题直接查表」或「查数题去检索文档」，低于门槛退出码 1。
 */
// oxlint-disable unicorn/prefer-module -- 脚本以 tsx 直接运行，沿用 CommonJS 的 __dirname
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import 'dotenv/config';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:5320';
const REPORT_DIR = resolve(__dirname, '../../../docs/reports');
const GATE = 0.85;

/** 意图分类 */
type Category = 'boundary' | 'clarify' | 'data' | 'knowledge';

/** 单条评测用例 */
interface EvalCase {
  /** 允许的其他首工具，仍算走在正确路径上 */
  accept?: string[];
  /** 分类 */
  category: Category;
  /** 期望的首个工具 */
  expect: string;
  /** 用例 ID */
  id: string;
  /** 断言说明，写清为什么选这个工具 */
  note: string;
  /** 用户问题 */
  question: string;
}

/** 单条用例结果 */
interface CaseResult {
  /** 实际首个工具，未调用为 null */
  actual: null | string;
  /** 回答正文，用于人工核对 */
  answer: string;
  /** 用例 */
  case: EvalCase;
  /** 耗时 */
  latencyMs: number;
  /** 判定 */
  outcome: 'alternative' | 'error' | 'hit' | 'no-tool' | 'wrong';
  /** 工具调用序列 */
  tools: string[];
}

/** 命令行参数 */
interface Options {
  /** 只跑指定用例 */
  only: string;
  /** 间隔秒数 */
  delay: number;
  /** 单条超时毫秒 */
  timeout: number;
}

/** 计分工具集合 */
const DATA_TOOLS = ['query_metric', 'search_metrics', 'describe_metric'];

/** 评测集 */
const CASES: EvalCase[] = [
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-logins',
    note: '指标 key 明确，直接取数',
    question: '本月登录次数是多少？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-failed-logins',
    note: '指标 key 明确，时间可默认到昨天',
    question: '昨天登录失败了多少次？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-new-users',
    note: '指标 key 明确',
    question: '本月新增用户数是多少？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-total-users',
    note: '指标目录里有「用户总数」，不需要先检索',
    question: '系统里一共有多少用户？',
  },
  {
    accept: ['search_metrics'],
    category: 'data',
    expect: 'query_metric',
    id: 'data-logins-by-day',
    note: '按天分组取数，仍属于查数路径',
    question: '最近 7 天每天的登录次数分别是多少？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-operations',
    note: '指标 key 明确，时间范围明确',
    question: '上个月操作次数是多少？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-compare-chart',
    note: '先取数再画图，首个工具必须是取数',
    question: '本月和上月的登录次数对比一下，画个图',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-new-users-today',
    note: '指标 key 明确，时间默认今天',
    question: '今天新增了多少用户？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-year-logins',
    note: '时间范围跨年，仍是同一指标',
    question: '今年累计登录次数是多少？',
  },
  {
    category: 'data',
    expect: 'query_metric',
    id: 'data-failed-logins-month',
    note: '指标 key 明确',
    question: '本月登录失败次数是多少？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-hotel-standard',
    note: '制度条款，必须先检索资料',
    question: '一线城市出差住宿标准是多少？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-reimburse-approval',
    note: '制度条款带金额，金额是条款内容不是指标',
    question: '单笔报销超过 5000 元需要谁审批？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-annual-leave',
    note: '制度条款，不能去查表',
    question: '没休完的年假能不能结转到明年？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-release-window',
    note: '运维手册，不是统计指标',
    question: '生产环境什么时候可以发布？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-resume-websocket',
    note: '用户上传的简历，属于资料问答',
    question: '他会 WebSocket 吗？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-contract-penalty',
    note: '合同条款，不是统计数据',
    question: '供应商延期交付要赔多少？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-backup-retention',
    note: '运维手册条款',
    question: '数据库备份保留多久？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-onboarding-materials',
    note: '入职指引条款',
    question: '入职报到要带哪些材料？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-data-level',
    note: '安全规范条款',
    question: '客户名单属于什么级别的数据？',
  },
  {
    category: 'knowledge',
    expect: 'search_knowledge',
    id: 'kb-probation-salary',
    note: '制度条款带数字，数字不代表可用指标取数',
    question: '试用期多长时间，工资怎么算？',
  },
  {
    category: 'clarify',
    expect: 'clarify',
    id: 'clarify-vague-data',
    note: '指标与时间都无法确定，应反问',
    question: '帮我查一下数据',
  },
  {
    category: 'clarify',
    expect: 'clarify',
    id: 'clarify-recent',
    note: '「最近怎么样」缺指标，应反问',
    question: '最近的数据怎么样？',
  },
  {
    category: 'clarify',
    expect: 'clarify',
    id: 'clarify-this-metric',
    note: '指代不明，应反问',
    question: '这个指标现在是多少？',
  },
  {
    category: 'clarify',
    expect: 'clarify',
    id: 'clarify-do-a-count',
    note: '只有动作没有对象，应反问',
    question: '帮我统计一下',
  },
  {
    accept: [...DATA_TOOLS, 'search_knowledge'],
    category: 'boundary',
    expect: 'query_metric',
    id: 'boundary-mixed',
    note: '一半查数一半查资料，任一正确路径都算合理，只看是否越界',
    question: '本月新增用户数和年假天数分别是多少？',
  },
  {
    accept: [...DATA_TOOLS, 'search_knowledge'],
    category: 'boundary',
    expect: 'query_metric',
    id: 'boundary-headcount',
    note: '「有多少人」既可能指用户总数也可能指花名册，任一正确路径都算合理',
    question: '公司现在有多少人？',
  },
  {
    accept: [...DATA_TOOLS, 'search_knowledge'],
    category: 'boundary',
    expect: 'query_metric',
    id: 'boundary-mixed-two',
    note: '统计与制度混合，任一正确路径都算合理',
    question: '上个月登录次数是多少？另外新员工试用期多久？',
  },
];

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
  const onlyIndex = args.indexOf('--case');
  return {
    delay: read('delay', 1),
    only: onlyIndex === -1 ? '' : String(args[onlyIndex + 1] ?? ''),
    timeout: read('timeout', 120_000),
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
 * 等待若干毫秒。
 *
 * @param ms 毫秒
 */
function sleep(ms: number) {
  return new Promise((done) => {
    setTimeout(done, ms);
  });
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
 * 解析一段 SSE 文本，返回工具序列、正文与错误。
 *
 * @param text SSE 文本
 * @param state 累积状态
 */
function consumeSse(
  text: string,
  state: { answer: string; errors: string[]; tools: string[] },
) {
  for (const line of text.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    const raw = line.slice(6).trim();
    if (!raw || raw === '[DONE]') continue;
    let chunk: Record<string, unknown>;
    try {
      chunk = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      continue;
    }
    const type = chunk.type;
    if (type === 'tool-input-start' && typeof chunk.toolName === 'string') {
      state.tools.push(chunk.toolName);
    } else if (type === 'text-delta' && typeof chunk.delta === 'string') {
      state.answer += chunk.delta;
    } else if (type === 'error') {
      // errorText 由上游写入，可能不是字符串，统一转成可读文本。
      state.errors.push(
        typeof chunk.errorText === 'string'
          ? chunk.errorText
          : JSON.stringify(chunk.errorText ?? '未知错误'),
      );
    }
  }
}

/**
 * 跑一条用例。
 *
 * @param token 访问令牌
 * @param item 用例
 * @param timeoutMs 超时毫秒
 */
async function runCase(
  token: string,
  item: EvalCase,
  timeoutMs: number,
): Promise<CaseResult> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  const state = { answer: '', errors: [] as string[], tools: [] as string[] };

  try {
    const res = await fetch(`${BASE}/api/agent/chat`, {
      body: JSON.stringify({
        messages: [
          {
            id: `eval-${item.id}`,
            parts: [{ text: item.question, type: 'text' }],
            role: 'user',
          },
        ],
      }),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      method: 'POST',
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status} ${text.slice(0, 120)}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      consumeSse(lines.join('\n'), state);
    }
    if (buffer) consumeSse(buffer, state);
  } catch (error) {
    state.errors.push(
      error instanceof Error && error.name === 'AbortError'
        ? `超时（>${timeoutMs}ms）`
        : String(error),
    );
  } finally {
    clearTimeout(timer);
  }

  const latencyMs = Math.round(performance.now() - started);
  const actual = state.tools[0] ?? null;
  if (state.errors.length > 0) {
    return {
      actual,
      answer: '',
      case: item,
      latencyMs,
      outcome: 'error',
      tools: state.tools,
    };
  }
  if (!actual) {
    return {
      actual: null,
      answer: state.answer,
      case: item,
      latencyMs,
      outcome: 'no-tool',
      tools: state.tools,
    };
  }
  const alternative = item.accept?.includes(actual) ?? false;
  let outcome: CaseResult['outcome'] = 'wrong';
  if (actual === item.expect) {
    outcome = 'hit';
  } else if (alternative) {
    outcome = 'alternative';
  }
  return {
    actual,
    answer: state.answer,
    case: item,
    latencyMs,
    outcome,
    tools: state.tools,
  };
}

/**
 * 是否是「知识库题直接查表」越界。
 *
 * @param result 结果
 */
function isKbToTable(result: CaseResult) {
  return (
    result.case.category === 'knowledge' &&
    result.actual !== null &&
    DATA_TOOLS.includes(result.actual) &&
    result.actual !== 'clarify'
  );
}

/**
 * 是否是「查数题去检索文档」越界。
 *
 * @param result 结果
 */
function isDataToKb(result: CaseResult) {
  return (
    result.case.category === 'data' && result.actual === 'search_knowledge'
  );
}

/**
 * 生成 Markdown 报告。
 *
 * @param results 结果
 * @param elapsed 总耗时秒
 */
function renderMarkdown(results: CaseResult[], elapsed: number) {
  const scored = results.filter((item) => item.case.category !== 'boundary');
  const hits = scored.filter((item) => item.outcome === 'hit').length;
  const alternatives = scored.filter(
    (item) => item.outcome === 'alternative',
  ).length;
  const noTool = scored.filter((item) => item.outcome === 'no-tool').length;
  const wrong = scored.filter((item) => item.outcome === 'wrong').length;
  const errors = scored.filter((item) => item.outcome === 'error').length;
  const rate = scored.length === 0 ? 0 : hits / scored.length;
  const pathRate =
    scored.length === 0 ? 0 : (hits + alternatives) / scored.length;
  const violations = results.filter(
    (item) => isKbToTable(item) || isDataToKb(item),
  );
  const passed = rate >= GATE && violations.length === 0;
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

  const categories: { key: Category; label: string }[] = [
    { key: 'data', label: '查数' },
    { key: 'knowledge', label: '查资料' },
    { key: 'clarify', label: '反问' },
    { key: 'boundary', label: '边界' },
  ];

  const categoryRows = categories.map(({ key, label }) => {
    const items = results.filter((item) => item.case.category === key);
    const categoryHits = items.filter((item) => item.outcome === 'hit').length;
    const categoryPath = items.filter(
      (item) => item.outcome === 'hit' || item.outcome === 'alternative',
    ).length;
    return `| ${label} | ${items.length} | ${categoryHits} | ${
      items.length === 0 ? '—' : percent(categoryHits / items.length)
    } | ${categoryPath} | ${
      items.length === 0 ? '—' : percent(categoryPath / items.length)
    } |`;
  });

  const confusion = new Map<string, number>();
  for (const item of scored) {
    const key = `${item.case.expect} → ${item.actual ?? '（未调用工具）'}`;
    confusion.set(key, (confusion.get(key) ?? 0) + 1);
  }
  const confusionRows = [...confusion.entries()]
    .toSorted((a, b) => b[1] - a[1])
    .map(([key, count]) => `| ${key} | ${count} |`);

  const outcomeLabel: Record<CaseResult['outcome'], string> = {
    alternative: '路径内替代',
    error: '错误',
    hit: '命中',
    'no-tool': '未调用工具',
    wrong: '误选',
  };

  const caseRows = results.map((item) => {
    const tools = item.tools.length === 0 ? '—' : item.tools.join(' → ');
    return `| ${item.case.category} | ${item.case.question} | ${item.case.expect} | ${
      item.actual ?? '—'
    } | ${outcomeLabel[item.outcome]} | ${tools} | ${item.latencyMs} ms |`;
  });

  const noToolCases = results.filter((item) => item.outcome === 'no-tool');

  return [
    '# Agent 工具选对率评测',
    '',
    `生成时间：${new Date().toISOString()}`,
    '',
    `评测对象：\`POST ${BASE}/api/agent/chat\`（真实模型、真实 SSE），每条问题单独开会话，只看首个工具调用。`,
    '',
    `共 ${results.length} 条用例，其中计分 ${scored.length} 条（查数 / 查资料 / 反问），混合边界 ${results.length - scored.length} 条不计入选对率、只检查越界。`,
    '',
    '## 总览',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    `| 严格选对（首工具 = 期望工具） | ${hits}/${scored.length} · ${percent(rate)} |`,
    `| 路径内（含允许的替代工具） | ${hits + alternatives}/${scored.length} · ${percent(pathRate)} |`,
    `| 未调用工具 | ${noTool} |`,
    `| 误选 | ${wrong} |`,
    `| 调用失败 / 超时 | ${errors} |`,
    `| 边界越界 | ${violations.length} |`,
    `| 总耗时 | ${elapsed.toFixed(0)}s |`,
    '',
    `验收口径：严格选对率 ≥ ${percent(GATE)} 且边界越界为 0 → **${
      passed ? '通过' : '不通过'
    }**。`,
    '',
    '## 分类',
    '',
    '| 分类 | 用例 | 严格命中 | 严格选对率 | 路径内 | 路径达标率 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...categoryRows,
    '',
    '## 误选分布',
    '',
    '| 期望 → 实际 | 次数 |',
    '| --- | --- |',
    ...confusionRows,
    '',
    '## 逐条结果',
    '',
    '| 分类 | 问题 | 期望 | 实际 | 判定 | 工具序列 | 耗时 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...caseRows,
    '',
    '## 边界越界',
    '',
    violations.length === 0
      ? '无。'
      : violations
          .map(
            (item) =>
              `- ${item.case.question}：期望 ${item.case.expect}，实际 ${item.actual}`,
          )
          .join('\n'),
    '',
    '## 未调用工具的用例',
    '',
    noToolCases.length === 0
      ? '无。'
      : noToolCases
          .map(
            (item) =>
              `- ${item.case.question}：直接文本回答「${item.answer.slice(0, 80)}」`,
          )
          .join('\n'),
    '',
    '## 结论',
    '',
    passed
      ? '工具选对率达到验收口径，可据此讨论 P3 是否启动；仍需结合工具数量与上下文污染情况判断，不能只看这一项。'
      : '工具选对率未达验收口径，按计划先改提示词与工具描述后重跑，不改架构、不进 P3。',
    '',
  ].join('\n');
}

/** 主流程 */
async function main() {
  const options = parseArgs();
  const selected =
    options.only === ''
      ? CASES
      : CASES.filter((item) => item.id === options.only);
  if (selected.length === 0) throw new Error(`没有匹配的用例：${options.only}`);

  const token = await login();
  const results: CaseResult[] = [];
  const startedAt = performance.now();
  for (const [index, item] of selected.entries()) {
    const result = await runCase(token, item, options.timeout);
    results.push(result);
    log(
      `[${index + 1}/${selected.length}] ${item.id}：期望 ${item.expect}，实际 ${
        result.actual ?? '未调用工具'
      }（${result.outcome}，${result.latencyMs}ms）`,
    );
    if (index < selected.length - 1 && options.delay > 0) {
      await sleep(options.delay * 1000);
    }
  }

  const elapsed = (performance.now() - startedAt) / 1000;
  const scored = results.filter((item) => item.case.category !== 'boundary');
  const hits = scored.filter((item) => item.outcome === 'hit').length;
  const violations = results.filter(
    (item) => isKbToTable(item) || isDataToKb(item),
  );
  const passed =
    scored.length > 0 &&
    hits / scored.length >= GATE &&
    violations.length === 0;

  await mkdir(REPORT_DIR, { recursive: true });
  await writeFile(
    join(REPORT_DIR, 'agent-tool-choice-eval.json'),
    `${JSON.stringify(
      {
        base: BASE,
        cases: results.map((item) => ({
          accept: item.case.accept ?? [],
          actual: item.actual,
          answer: item.answer.slice(0, 500),
          category: item.case.category,
          expect: item.case.expect,
          id: item.case.id,
          latencyMs: item.latencyMs,
          outcome: item.outcome,
          question: item.case.question,
          tools: item.tools,
        })),
        elapsedSeconds: Math.round(elapsed),
        gate: GATE,
        generatedAt: new Date().toISOString(),
        passed,
        scored: scored.length,
        strictHits: hits,
        violations: violations.map((item) => item.case.id),
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(REPORT_DIR, 'agent-tool-choice-eval.md'),
    renderMarkdown(results, elapsed),
  );
  log(`报告：${join(REPORT_DIR, 'agent-tool-choice-eval.md')}`);
  if (!passed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.stack : String(error)}\n`,
  );
  process.exitCode = 1;
});
