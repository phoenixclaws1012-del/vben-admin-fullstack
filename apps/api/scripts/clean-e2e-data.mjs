#!/usr/bin/env node
/**
 * 清理 e2e 自动化测试留下的脏数据。
 *
 * 默认只做体检（dry-run），加 --apply 才真正删除。删除范围：
 * 1. sys_transfer_task 里 `file_name` 以 e2e 开头的导入导出任务（含磁盘文件）
 * 2. sys_user 里 username 以 e2e 开头的测试账号
 * 3. 上述账号产生的 sys_login_log / sys_log 记录、sys_notice_read 已读记录
 * 4. Redis 里这些账号的登录会话（auth:session:* / auth:sessions 索引）
 * 5. dashboard 概况缓存（数据变了要重新聚合）
 *
 * 用法：
 *   node scripts/clean-e2e-data.mjs           # 只看会删什么
 *   node scripts/clean-e2e-data.mjs --apply   # 真正删除
 */
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import Redis from 'ioredis';
import pg from 'pg';

const API_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APPLY = process.argv.includes('--apply');
const PREFIX = 'e2e%';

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
    db: {
      host: process.env.DB_HOST ?? env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? env.DB_PORT ?? 5432),
      user: process.env.DB_USER ?? env.DB_USER ?? 'vben',
      password: process.env.DB_PASSWORD ?? env.DB_PASSWORD ?? 'vben123456',
      database: process.env.DB_NAME ?? env.DB_NAME ?? 'vben_admin',
    },
    redis: {
      host: process.env.REDIS_HOST ?? env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? env.REDIS_PORT ?? 6379),
      password: (process.env.REDIS_PASSWORD ?? env.REDIS_PASSWORD) || undefined,
    },
  };
}

const { db, redis } = loadEnv();
const client = new pg.Client(db);
await client.connect();

const query = async (sql, params = []) => {
  const result = await client.query(sql, params);
  return result.rows;
};

/** 删除前先记下账号 ID，后面要清 Redis 里的 auth:user:<id> 索引 */
const userRows = await query(`select id from sys_user where username like $1`, [
  PREFIX,
]);
const e2eUserIds = userRows.map((row) => row.id);

/** 统计将要处理的数据 */
const [tasks] = await query(
  `select count(*)::int as count from sys_transfer_task where file_name like $1`,
  [PREFIX],
);
const [taskFiles] = await query(
  `select count(*)::int as count
     from sys_transfer_task
    where file_name like $1
      and (file_path is not null or error_file is not null)`,
  [PREFIX],
);
const [users] = await query(
  `select count(*)::int as count from sys_user where username like $1`,
  [PREFIX],
);
const [loginLogs] = await query(
  `select count(*)::int as count from sys_login_log where username like $1`,
  [PREFIX],
);
const [opLogs] = await query(
  `select count(*)::int as count from sys_log where username like $1`,
  [PREFIX],
);
const [noticeReads] = await query(
  `select count(nr.id)::int as count
     from sys_notice_read nr
     join sys_user u on nr.user_id = u.id::text
    where u.username like $1`,
  [PREFIX],
);

console.warn(`[${APPLY ? 'apply' : 'dry-run'}] 待清理数据：`, {
  导入导出任务: tasks.count,
  任务文件: taskFiles.count,
  测试账号: users.count,
  登录日志: loginLogs.count,
  操作日志: opLogs.count,
  公告已读: noticeReads.count,
});

if (!APPLY) {
  console.warn('未加 --apply，未做任何修改。');
  await client.end();
  process.exit(0);
}

/** 任务 ID，用于删除磁盘文件 */
const taskRows = await query(
  `select id from sys_transfer_task where file_name like $1`,
  [PREFIX],
);
const taskIds = taskRows.map((row) => row.id);

await client.query('begin');
try {
  const noticeResult = await client.query(
    `delete from sys_notice_read nr
      using sys_user u
      where nr.user_id = u.id::text and u.username like $1`,
    [PREFIX],
  );
  const loginResult = await client.query(
    `delete from sys_login_log where username like $1`,
    [PREFIX],
  );
  const logResult = await client.query(
    `delete from sys_log where username like $1`,
    [PREFIX],
  );
  const taskResult = await client.query(
    `delete from sys_transfer_task where file_name like $1`,
    [PREFIX],
  );
  const userResult = await client.query(
    `delete from sys_user where username like $1`,
    [PREFIX],
  );
  await client.query('commit');
  console.warn('已删除：', {
    导入导出任务: taskResult.rowCount,
    测试账号: userResult.rowCount,
    登录日志: loginResult.rowCount,
    操作日志: logResult.rowCount,
    公告已读: noticeResult.rowCount,
  });
} catch (error) {
  await client.query('rollback');
  console.error('删除失败，已回滚：', error.message);
  await client.end();
  process.exit(1);
}

// 删除任务对应的磁盘文件：<taskId>.upload / <taskId>.csv / <taskId>.error ...
const storageDir = resolve(
  process.env.TRANSFER_STORAGE_DIR ?? join(API_DIR, 'storage', 'transfer'),
);
let removedFiles = 0;
if (existsSync(storageDir)) {
  const { readdirSync } = await import('node:fs');
  const ids = new Set(taskIds);
  for (const name of readdirSync(storageDir)) {
    const id = name.split('.')[0];
    if (!ids.has(id)) continue;
    try {
      unlinkSync(join(storageDir, name));
      removedFiles += 1;
    } catch (error) {
      console.warn(`删除文件失败 ${name}:`, error.message);
    }
  }
}
console.warn('已删除任务文件：', removedFiles);

// 清理这些账号在 Redis 里的在线会话（会话是 hash 结构，字段为 username）
const redisClient = new Redis(redis);
let removedSessions = 0;
let cursor = '0';
do {
  const [next, keys] = await redisClient.scan(
    cursor,
    'MATCH',
    'auth:session:*',
    'COUNT',
    200,
  );
  cursor = next;
  for (const key of keys) {
    const record = await redisClient.hgetall(key);
    const username = record.username ?? '';
    if (!username.toLowerCase().startsWith('e2e')) continue;
    await redisClient.del(key);
    await redisClient.srem('auth:sessions', key.slice('auth:session:'.length));
    removedSessions += 1;
  }
} while (cursor !== '0');
console.warn('已删除在线会话：', removedSessions);

// auth:user:<userId> 是用户到会话的集合，账号删除后一并清掉
for (const userId of e2eUserIds) {
  await redisClient.del(`auth:user:${userId}`);
}
console.warn('已清理用户会话索引：', e2eUserIds.length);

// 概况聚合缓存失效，避免继续返回旧数字
const cacheKeys = await redisClient.keys('dashboard:*');
if (cacheKeys.length > 0) await redisClient.del(...cacheKeys);
console.warn('已清理概况缓存：', cacheKeys.length);

await redisClient.quit();
await client.end();
console.warn('完成。');
