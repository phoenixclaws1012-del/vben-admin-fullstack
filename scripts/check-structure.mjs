#!/usr/bin/env node
/**
 * 目录结构检查：前端页面模板 + 后端 agent/ 根目录收口。
 *
 * 规则见 `docs/structure.md`：
 *   1. 列表页（`list.vue`）必须有同目录 `data.ts`（列 / 搜索项 / 表单配置）；
 *   2. 列表页不超过 400 行，超过说明该拆模块了；
 *   3. 页面私有组件统一放 `modules/`，不再新建 `components/`；
 *   4. 后端 `agent/` 根目录不放 controller / service，必须进 feature 子目录；
 *   5. 后端实体文件只能放 `<module>/entities/`，不再散在模块根或 dto/；
 *   6. 跨域不得按值 import 对方域的实体，同域共享或改走 module 导出的 service
 *      （`import type` 只借类型不算依赖，允许）；
 *   7. 每个后端模块必须有 `README.md`。
 *
 * 存量页面按白名单放行，避免一次性大改；新增或改动白名单外的页面必须合规。
 * 白名单只允许缩小，不允许扩大：迁移完一个就从这里删一个。
 *
 * 用法：node scripts/check-structure.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viewsDir = path.join(root, 'apps/web-admin/src/views');
const apiSrcDir = path.join(root, 'apps/api/src');

/** 单页行数上限（script + template） */
const MAX_PAGE_LINES = 400;

/** 存量：还没有 data.ts 的列表页 */
const LEGACY_MISSING_DATA = new Set();

/** 存量：超过 400 行、待拆分的列表页 */
const LEGACY_OVERSIZED = new Set();

/** 存量：仍在用 components/ 的页面，迁移到 modules/ 后删除 */
const LEGACY_COMPONENTS = new Set();

/** 递归列出目录 */
function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(full);
      walk(full, out);
    }
  }
  return out;
}

const dirs = [viewsDir, ...walk(viewsDir)];
const failures = [];
/** @type {{ components: string[], missingData: string[], oversized: string[] }} */
const legacy = { components: [], missingData: [], oversized: [] };
let listPages = 0;

for (const dir of dirs) {
  const rel = path.relative(viewsDir, dir).split(path.sep).join('/') || '.';
  const entries = readdirSync(dir);
  if (entries.includes('list.vue')) {
    listPages += 1;
    const pagePath = path.join(dir, 'list.vue');
    const lines = readFileSync(pagePath, 'utf8').split('\n').length - 1;

    if (!entries.includes('data.ts')) {
      if (LEGACY_MISSING_DATA.has(rel)) legacy.missingData.push(rel);
      else
        failures.push(
          `${rel}/list.vue 缺少 data.ts：列、搜索项、表单配置请放同目录 data.ts`,
        );
    }

    if (lines > MAX_PAGE_LINES) {
      const key = `${rel}/list.vue`;
      if (LEGACY_OVERSIZED.has(key))
        legacy.oversized.push(`${key}（${lines} 行）`);
      else
        failures.push(
          `${key} 共 ${lines} 行，超过 ${MAX_PAGE_LINES} 行：请拆到 data.ts / model.ts / modules/`,
        );
    }
  }

  if (entries.includes('components')) {
    if (LEGACY_COMPONENTS.has(rel)) legacy.components.push(rel);
    else
      failures.push(
        `${rel}/components/ 不符合约定：页面私有组件统一放 modules/，跨页共享放 src/components/`,
      );
  }
}

// 后端：agent/ 根目录只允许 module 与模块级 spec，feature 文件必须进子目录
const agentCoreDir = path.join(apiSrcDir, 'modules', 'agent');
if (existsSync(agentCoreDir)) {
  for (const entry of readdirSync(agentCoreDir)) {
    if (/\.(?:controller|service)\.ts$/.test(entry)) {
      failures.push(
        `agent/${entry} 位于模块根：controller / service 请放进对应 feature 子目录`,
      );
    }
  }
}

/**
 * 后端模块的域划分。同一域内允许共享实体，跨域必须走 module 导出的 service。
 * 新增模块要在这里登记归属，否则按「独占一个域」处理。
 */
const MODULE_DOMAIN = new Map([
  ['agent', 'agent'],
  ['agent-tools', 'agent'],
  ['agents', 'agent'],
  ['audit', 'agent'],
  ['data-scope', 'platform'],
  ['knowledge', 'knowledge'],
  ...[
    'auth',
    'cache',
    'config',
    'csv',
    'dashboard',
    'depts',
    'dict',
    'files',
    'health',
    'job',
    'log',
    'menu',
    'misc',
    'monitor',
    'notice',
    'online',
    'posts',
    'roles',
    'timezone',
    'transfer',
    'users',
  ].map((name) => [name, 'system']),
]);

/** 递归列出目录下的文件 */
function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

/** 收集一段 import 语句（支持跨行），返回类型导入标记与模块说明符 */
function readImports(source) {
  const lines = source.split('\n');
  const result = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*import\b/.test(lines[i])) continue;
    let text = lines[i];
    let end = i;
    while (!/from\s+['"][^'"]+['"]/.test(text) && end < lines.length - 1) {
      end += 1;
      text += `\n${lines[end]}`;
    }
    const spec = text.match(/from\s+['"]([^'"]+)['"]/);
    if (!spec) continue;
    result.push({
      isTypeOnly: /^\s*import\s+type\b/.test(text),
      specifier: spec[1],
    });
    i = end;
  }
  return result;
}

const moduleDir = path.join(apiSrcDir, 'modules');
const moduleNames = existsSync(moduleDir)
  ? readdirSync(moduleDir).filter((entry) =>
      statSync(path.join(moduleDir, entry)).isDirectory(),
    )
  : [];

let entityFiles = 0;
let crossDomainImports = 0;
const crossDomains = [];

for (const moduleName of moduleNames) {
  const modulePath = path.join(moduleDir, moduleName);
  if (!existsSync(path.join(modulePath, 'README.md'))) {
    failures.push(
      `modules/${moduleName}/ 缺少 README.md：一个模块一个 README（职责、表、接口、依赖、坑）`,
    );
  }

  for (const file of walkFiles(modulePath)) {
    const base = path.basename(file);
    if (base.endsWith('.entity.ts')) {
      entityFiles += 1;
      if (path.basename(path.dirname(file)) !== 'entities') {
        failures.push(
          `${path.relative(root, file)}：实体只能放 <module>/entities/`,
        );
      }
    }
    if (!file.endsWith('.ts')) continue;

    for (const { isTypeOnly, specifier } of readImports(
      readFileSync(file, 'utf8'),
    )) {
      if (!specifier.startsWith('.')) continue;
      const target = path
        .normalize(path.join(path.dirname(file), specifier))
        .replace(/\.ts$/, '');
      const matched = target.match(
        /[\\/]modules[\\/]([^\\/]+)[\\/]entities[\\/][^\\/]+\.entity$/,
      );
      if (!matched) continue;
      const targetModule = matched[1];
      if (targetModule === moduleName) continue;
      const fromDomain = MODULE_DOMAIN.get(moduleName) ?? moduleName;
      const toDomain = MODULE_DOMAIN.get(targetModule) ?? targetModule;
      if (fromDomain === toDomain) continue;
      crossDomainImports += 1;
      if (isTypeOnly) {
        crossDomains.push(
          `${path.relative(root, file)} → ${targetModule}/entities（仅类型）`,
        );
        continue;
      }
      failures.push(
        `${path.relative(root, file)}：跨域按值 import ${targetModule}/entities，请改用该域 module 导出的 service`,
      );
    }
  }
}

const legacyCount =
  legacy.missingData.length +
  legacy.oversized.length +
  legacy.components.length;

console.log(`页面结构检查：${listPages} 个列表页`);
console.log(
  `后端模块检查：${moduleNames.length} 个模块，${entityFiles} 个实体文件，跨域实体引用 ${crossDomainImports} 处（其中仅类型 ${crossDomains.length} 处）`,
);

if (legacyCount > 0) {
  console.log(
    `\n存量待迁移 ${legacyCount} 处（不阻塞，迁移后请从白名单删除）：`,
  );
  for (const item of legacy.missingData) console.log(`  - ${item} 缺 data.ts`);
  for (const item of legacy.oversized) console.log(`  - ${item} 超长`);
  for (const item of legacy.components) console.log(`  - ${item}/components/`);
}

if (crossDomains.length > 0) {
  console.log(`\n跨域仅类型引用 ${crossDomains.length} 处（允许，登记备查）：`);
  for (const item of crossDomains) console.log(`  - ${item}`);
}

if (failures.length > 0) {
  console.error(`\n结构违规 ${failures.length} 处：`);
  for (const item of failures) console.error(`  - ${item}`);
  process.exitCode = 1;
} else {
  console.log('\n页面与后端目录全部合规。');
}
