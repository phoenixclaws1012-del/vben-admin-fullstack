#!/usr/bin/env node

/**
 * 回填会话活跃索引 auth:sessions:active。
 *
 * 空闲巡检改成按分值范围查询后，依赖该索引的 score = lastActiveAt。
 * 本次改动之前创建的会话没有写入该索引，虽然用户下次请求时 touch 会自动补，
 * 但再也不会回来的会话就永远扫不到。线上首次发布后跑一次即可。
 *
 * 默认只做体检（dry-run），加 --apply 才真正写入。幂等，重复执行无副作用。
 *
 * 用法：
 *   node scripts/backfill-session-active-index.mjs           # 只看会补多少条
 *   node scripts/backfill-session-active-index.mjs --apply   # 真正写入
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import Redis from 'ioredis';

const API_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APPLY = process.argv.includes('--apply');
const SESSION_KEY = 'auth:session:';
const ACTIVE_INDEX = 'auth:sessions:active';
const BATCH_SIZE = 500;

/** 读取 .env，缺省值时用本地开发默认配置 */
function loadEnv() {
  const file = join(API_DIR, '.env');
  const env = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const match = /^\s*([\w.-]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match || line.trim().startsWith('#')) continue;
      env[match[1]] = match[2].replaceAll(/^["']|["']$/g, '');
    }
  }
  return {
    host: process.env.REDIS_HOST ?? env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD ?? env.REDIS_PASSWORD ?? undefined,
  };
}

/** 扫描全部会话键，回填缺失的活跃索引 */
async function main() {
  const redis = new Redis({ ...loadEnv(), maxRetriesPerRequest: 2 });

  let cursor = '0';
  let scanned = 0;
  let missing = 0;
  let batch = [];

  const flush = async () => {
    if (batch.length === 0) return;
    if (APPLY) await redis.zadd(ACTIVE_INDEX, ...batch);
    batch = [];
  };

  try {
    do {
      const [next, keys] = await redis.scan(
        cursor,
        'MATCH',
        `${SESSION_KEY}*`,
        'COUNT',
        200,
      );
      cursor = next;
      for (const key of keys) {
        scanned += 1;
        const sid = key.slice(SESSION_KEY.length);
        const score = await redis.zscore(ACTIVE_INDEX, sid);
        if (score !== null) continue;
        const lastActiveAt = await redis.hget(key, 'lastActiveAt');
        const value = Number(lastActiveAt);
        if (!Number.isFinite(value) || value <= 0) continue;
        missing += 1;
        batch.push(value, sid);
        if (batch.length >= BATCH_SIZE * 2) await flush();
      }
    } while (cursor !== '0');
    await flush();
  } finally {
    await redis.quit();
  }

  console.warn(
    `${APPLY ? '已回填' : '待回填'} ${missing} 条活跃索引，扫描会话 ${scanned} 个`,
  );
  if (!APPLY && missing > 0) {
    console.warn('加上 --apply 才会真正写入');
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
