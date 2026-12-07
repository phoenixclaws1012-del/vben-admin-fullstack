#!/usr/bin/env node
/**
 * 权限码一致性检查。
 *
 * 菜单表里的 auth_code 是按钮权限的唯一来源：前端 `v-access:code` / 表格 `auth`
 * 与后端 `@Permissions()` 都必须能在菜单种子里找到对应记录，否则除超管外
 * 对应按钮不会显示、接口也会 403。
 *
 * 检查三方：
 *   1. 前端使用 - 菜单定义  => 错误（按钮永远不会显示）
 *   2. 接口使用 - 菜单定义  => 错误（非超管无人能调用）
 *   3. 菜单定义 - 接口使用  => 提示（List/Data 等路由级权限可只用于菜单）
 *
 * 用法：node scripts/check-permissions.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 权限码统一为「模块:资源:动作」三段式，例如 System:User:Create。
const CODE_PATTERN = /[A-Z][A-Za-z]*:[A-Z][A-Za-z]*:[A-Z][A-Za-z]*/g;

/** 递归收集目录下指定后缀的文件 */
function walk(dir, extensions, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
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

/** 从一批文件中提取权限码集合 */
function collect(files) {
  const codes = new Set();
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const match of content.matchAll(CODE_PATTERN)) {
      codes.add(match[0]);
    }
  }
  return codes;
}

function diff(left, right) {
  return [...left]
    .filter((code) => !right.has(code))
    .toSorted((a, b) => a.localeCompare(b));
}

const menuFiles = [
  path.join(root, 'apps/api/src/seed/seed-data.ts'),
  ...walk(path.join(root, 'apps/api/src/database/migrations'), ['.ts']),
];
const apiFiles = walk(path.join(root, 'apps/api/src'), ['.ts']).filter(
  (file) => !file.endsWith('.spec.ts'),
);
const webFiles = walk(path.join(root, 'apps/web-admin/src'), ['.ts', '.vue']);

const menuCodes = collect(menuFiles);
const apiCodes = collect(apiFiles);
const webCodes = collect(webFiles);

const webMissing = diff(webCodes, menuCodes);
const apiMissing = diff(apiCodes, menuCodes);
const menuOnly = diff(menuCodes, new Set([...apiCodes, ...webCodes]));

const report = [
  `菜单定义 ${menuCodes.size} 个权限码，接口使用 ${apiCodes.size} 个，前端使用 ${webCodes.size} 个。`,
];

if (webMissing.length > 0) {
  report.push('', '前端使用了菜单中不存在的权限码（按钮将不会显示）：');
  for (const code of webMissing) report.push(`  - ${code}`);
}
if (apiMissing.length > 0) {
  report.push('', '接口使用了菜单中不存在的权限码（非超管将 403）：');
  for (const code of apiMissing) report.push(`  - ${code}`);
}
if (menuOnly.length > 0) {
  report.push('', '仅菜单使用的权限码（通常是 List/Data 路由权限，允许）：');
  for (const code of menuOnly) report.push(`  - ${code}`);
}

console.log(report.join('\n'));

if (webMissing.length > 0 || apiMissing.length > 0) {
  process.exitCode = 1;
}
