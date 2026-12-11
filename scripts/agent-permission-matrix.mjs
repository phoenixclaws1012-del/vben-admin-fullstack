#!/usr/bin/env node
/**
 * Agent 权限矩阵生成脚本（只读，不写库）。
 *
 * 从代码静态推导「接口 × 权限码 × 角色」矩阵，避免凭记忆手写：
 *   1. 遍历 Agent 相关控制器，解析 `@Controller()` 基路径、路由装饰器与 `@Permissions()`；
 *   2. 从种子数据与迁移文件解析菜单 `auth_code ↔ id` 映射；
 *   3. 解析 admin 角色被授予的菜单 id（种子 `AGENT_ADMIN_MENU_IDS` + 各迁移 `adminIds`），
 *      超管（super）由守卫放行全部权限；普通用户（user/guest）不持有任何 Agent 权限码。
 *
 * 角色列口径：
 *   - super：✓ 超管在 `codesForUser` 返回全部权限码，天然放行。
 *   - admin：✓ 当接口权限码对应菜单 id 出现在 admin 授权集合；否则 —。
 *   - 普通：— 普通用户/访客未授予 Agent 权限码。
 *
 * 用法：
 *   node scripts/agent-permission-matrix.mjs            # 打印到 stdout
 *   node scripts/agent-permission-matrix.mjs --write   # 写回 docs/agent-permission-matrix.md
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Agent 控制器所在目录 */
const CONTROLLER_DIRS = [
  'apps/api/src/modules/agent-core',
  'apps/api/src/modules/agent-tools',
  'apps/api/src/modules/knowledge',
  'apps/api/src/modules/audit',
];

const MENU_FILES = [
  join(root, 'apps/api/src/seed/seed-data.ts'),
  ...readdirSync(join(root, 'apps/api/src/database/migrations'))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(root, 'apps/api/src/database/migrations', name)),
];

const ROUTE_RE = /@(Get|Post|Put|Delete|Patch)\(\s*'([^']*)'/;
const PERM_RE = /@Permissions\(\s*'([^']+)'/;
const CONTROLLER_RE = /@Controller\(\s*'([^']*)'/;
const METHOD_START_RE = /async\s+\w+\s*\(/;

/** 递归收集目录下指定后缀文件 */
function walk(dir, extensions, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      walk(full, extensions, out);
    } else if (extensions.some((ext) => entry.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

/** 提取数组字面量里的全部引号字符串，例如 `['21805', '2180501']` */
function extractArrayLiterals(source, arrayName) {
  const re = new RegExp(`${arrayName}\\s*=\\s*\\[([\\s\\S]*?)\\]`);
  const match = source.match(re);
  if (!match) return [];
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/** 从种子对象字面量解析 id ↔ authCode 映射 */
function parseSeedMenuMap(source) {
  const map = new Map();
  const re = /id:\s*'([^']+)'[\s\S]{0,300}?authCode:\s*'([^']+)'/g;
  for (const m of source.matchAll(re)) {
    map.set(m[2], m[1]);
  }
  return map;
}

/** 从迁移 SQL INSERT 元组解析 id ↔ auth_code 映射 */
function parseMigrationMenuMap(source) {
  const map = new Map();
  const re = /\(\s*'([^']+)',[\s\S]*?'(Agent:[^']+)'/g;
  for (const m of source.matchAll(re)) {
    map.set(m[2], m[1]);
  }
  return map;
}

/** 解析 admin 被授予的菜单 id 集合 */
function parseAdminGrantIds(seedSource) {
  const ids = new Set(extractArrayLiterals(seedSource, 'AGENT_ADMIN_MENU_IDS'));
  for (const file of MENU_FILES) {
    if (!file.endsWith('.ts')) continue;
    const source = readFileSync(file, 'utf8');
    for (const id of extractArrayLiterals(source, 'adminIds')) ids.add(id);
  }
  return ids;
}

/** 解析单个控制器：返回路由记录列表 */
function parseController(file) {
  const source = readFileSync(file, 'utf8');
  const baseMatch = source.match(CONTROLLER_RE);
  const base = baseMatch ? baseMatch[1] : '';
  const lines = source.split('\n');

  const records = [];
  const methodStarts = lines
    .map((line, index) => ({ index, line }))
    .filter(({ line }) => METHOD_START_RE.test(line));

  for (const { index } of methodStarts) {
    // 向上收集该方法上方的装饰器（连续的 @ 开头行）
    const decorators = [];
    let cursor = index - 1;
    while (cursor >= 0 && /^\s*@/.test(lines[cursor])) {
      decorators.unshift(lines[cursor]);
      cursor -= 1;
    }
    const route = decorators.map((line) => line.match(ROUTE_RE)).find(Boolean);
    const perm = decorators.map((line) => line.match(PERM_RE)).find(Boolean);
    if (!route) continue;

    const method = route[1].toUpperCase();
    const path = `/${base}/${route[2]}`.replaceAll('//', '/');
    records.push({
      file: relative(root, file),
      method,
      path,
      perm: perm ? perm[1] : '',
    });
  }
  return records;
}

/** 收集菜单 code → id 映射与 admin 授权集合 */
const seedSource = readFileSync(MENU_FILES[0], 'utf8');
const codeToId = new Map(parseSeedMenuMap(seedSource));
for (const file of MENU_FILES) {
  if (!file.endsWith('.ts')) continue;
  const source = readFileSync(file, 'utf8');
  for (const [code, id] of parseMigrationMenuMap(source))
    codeToId.set(code, id);
}
const adminGrantIds = parseAdminGrantIds(seedSource);

/** 汇总全部 Agent 接口 */
const controllers = CONTROLLER_DIRS.flatMap((dir) =>
  walk(join(root, dir), ['.controller.ts']),
).filter((file) => !file.endsWith('.spec.ts'));

const rows = controllers
  .flatMap((file) => parseController(file))
  .toSorted(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
  );

function adminMark(perm) {
  if (!perm) return '✓（登录即可）';
  const id = codeToId.get(perm);
  return id && adminGrantIds.has(id) ? '✓' : '—';
}

const lines = [
  '# Agent 接口权限矩阵',
  '',
  '> **本文件由脚本生成，请勿手工修改。**',
  '>',
  `> 生成命令：\`node scripts/agent-permission-matrix.mjs --write\``,
  '>',
  '> 数据来源：`apps/api/src/modules/**` 控制器装饰器、`apps/api/src/seed/seed-data.ts` 与 `apps/api/src/database/migrations/`。',
  '',
  '## 角色口径',
  '',
  '- **super（超级管理员）**：守卫放行全部权限码，所有 Agent 接口均可访问。',
  '- **admin（管理员）**：仅可访问授权集合内的菜单/按钮对应接口；下表按种子与迁移授权逐项标注。',
  '- **普通（user / guest）**：未授予任何 Agent 权限码，Agent 配置/运维接口均不可访问。',
  '',
  '## 接口 × 权限码 × 角色',
  '',
  '| 方法 | 接口 | 权限码 | super | admin | 普通 |',
  '| --- | --- | --- | --- | --- | --- |',
  '',
];

for (const row of rows) {
  const perm = row.perm || '登录即可（无按钮权限）';
  const superMark = '✓';
  const normalMark = row.perm ? '—' : '✓（登录即可）';
  lines.push(
    `| ${row.method} | \`${row.path}\` | ${perm} | ${superMark} | ${adminMark(row.perm)} | ${normalMark} |`,
  );
}

lines.push('', `共 ${rows.length} 个接口。`, '');

const output = lines.join('\n');

const writeFlag = process.argv.includes('--write');
if (writeFlag) {
  const target = join(root, 'docs/agent-permission-matrix.md');
  writeFileSync(target, output, 'utf8');
  console.log(`已写入 ${relative(root, target)}（${rows.length} 个接口）`);
} else {
  console.log(output);
}
