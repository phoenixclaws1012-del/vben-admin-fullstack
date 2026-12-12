#!/usr/bin/env node
/**
 * 列表接口数据范围标注检查。
 *
 * 规则：所有返回列表的 GET 接口（路由为 `list` 或以 `/list` 结尾、以及角色成员
 * `:id/users`）必须显式标注 `@ScopedList()` 或 `@GlobalList()`：
 *   - ScopedList：列表需要按登录用户的数据范围过滤；
 *   - GlobalList：全局配置数据，不受数据范围限制。
 *
 * 标注本身不改变运行时行为，它的价值是让“是否需要数据权限”成为代码里必须
 * 回答的问题，避免新增列表接口时漏掉过滤，造成越权读取。
 *
 * 用法：node scripts/check-data-scope.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleDir = path.join(root, 'apps/api/src/modules');

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      walk(full, out);
    } else if (entry.endsWith('.controller.ts')) {
      out.push(full);
    }
  }
  return out;
}

const markerPattern = /@Get\(\s*'(?:list|:id\/users)'\s*\)/;
const scopePattern = /@(?:ScopedList|GlobalList)\(\)/;

const violations = [];
let total = 0;
const counts = { global: 0, user: 0 };

for (const file of walk(moduleDir)) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    if (!markerPattern.test(line)) return;
    total += 1;
    let scope = null;
    // 向上：装饰器写在路由上方的常规写法
    for (let i = index - 1; i >= Math.max(0, index - 15); i -= 1) {
      if (scopePattern.test(lines[i])) {
        scope = lines[i].includes('GlobalList') ? 'global' : 'user';
        break;
      }
      // 遇到上一个路由声明说明已经到了别的接口，停止回溯
      if (/@(?:Get|Post|Put|Patch|Delete)\(/.test(lines[i])) break;
    }
    // 向下：装饰器可以写在路由下方，遇到方法签名或下一条路由即停止
    if (!scope) {
      for (let i = index + 1; i < Math.min(lines.length, index + 10); i += 1) {
        if (scopePattern.test(lines[i])) {
          scope = lines[i].includes('GlobalList') ? 'global' : 'user';
          break;
        }
        if (
          /@(?:Get|Post|Put|Patch|Delete)\(/.test(lines[i]) ||
          /^\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*\(/.test(lines[i])
        ) {
          break;
        }
      }
    }
    if (scope) {
      counts[scope] += 1;
    } else {
      violations.push(
        `${path.relative(root, file)}:${index + 1} ${line.trim()}`,
      );
    }
  });
}

if (violations.length > 0) {
  console.error(`列表接口未标注数据范围（${violations.length}/${total}）：`);
  for (const item of violations) console.error(`  - ${item}`);
  console.error('请补充 @ScopedList() 或 @GlobalList()。');
  process.exit(1);
}

console.log(
  `列表接口数据范围标注检查通过：${total} 个（按用户范围 ${counts.user}，全局配置 ${counts.global}）。`,
);
