import type { MetricDefinitionEntity } from '../agent/entities/metric-definition.entity';

import { Pool } from 'pg';

import { buildMetricSql } from './metric-query.builder';

import 'dotenv/config';

/** 本地库连接（与 data-source 默认值一致；CI/无库环境自动跳过） */
const pool = new Pool({
  database: process.env.DB_NAME ?? 'vben_admin',
  host: process.env.DB_HOST ?? '127.0.0.1',
  max: 1,
  password: process.env.DB_PASSWORD ?? 'vben123456',
  port: Number(process.env.DB_PORT ?? 55_432),
  user: process.env.DB_USER ?? 'vben',
});

function metric(
  overrides: Partial<MetricDefinitionEntity>,
): MetricDefinitionEntity {
  return {
    dimensions: ['dept_id', 'username'],
    expression: 'COUNT(*)',
    key: 'metric',
    name: '指标',
    sourceTable: 'sys_user',
    timeField: 'create_time',
    ...overrides,
  } as MetricDefinitionEntity;
}

const allScope = { all: true, deptIds: [], selfOnly: false, userId: '' };

/** 组装并在本地库真实执行，返回首行 value */
async function runPreview(
  overrides: Partial<MetricDefinitionEntity>,
  dimension?: string,
) {
  const built = buildMetricSql({
    dimension,
    from: '2000-01-01',
    limit: 20,
    metric: metric(overrides),
    scope: allScope,
    timeZone: 'Asia/Shanghai',
    to: '2100-01-01',
  });
  const result = await pool.query(built.sql, built.params);
  return { built, rows: result.rows };
}

describe('指标 SQL 本地库真实执行', () => {
  let dbAvailable = false;

  beforeAll(async () => {
    try {
      await pool.query('SELECT 1');
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('log 分支未限定列名 status 不再歧义：子查询不暴露 status，真实执行通过', async () => {
    if (!dbAvailable) return;

    const { built, rows } = await runPreview({
      expression: 'COUNT(*) FILTER (WHERE status = 0)',
      key: 'failed_logins',
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
    });

    // u 子查询只投影 id/dept_id，不带 sys_user.status
    expect(built.sql).not.toContain('u.status');
    expect(built.sql).not.toContain('"sys_user" u');
    expect(rows.length).toBeGreaterThan(0);
    const value = Number(rows[0].value);
    expect(Number.isFinite(value)).toBe(true);
  });

  it('全局口径不因主体被删除而丢行：与表内总行数一致', async () => {
    if (!dbAvailable) return;

    const { rows } = await runPreview({
      key: 'logins',
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
    });
    const raw = await pool.query(
      `SELECT COUNT(*)::int AS total FROM "sys_login_log"`,
    );

    // LEFT JOIN 下每条日志仍保留一行；历史上按 username INNER JOIN 会漏掉孤儿行
    expect(Number(rows[0].value)).toBe(Number(raw.rows[0].total));
  });

  it('logins（log）与 new_users（user）回归真实执行均返回数值', async () => {
    if (!dbAvailable) return;

    const logins = await runPreview({
      key: 'logins',
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
    });
    expect(Number.isFinite(Number(logins.rows[0].value))).toBe(true);

    const newUsers = await runPreview({
      key: 'new_users',
      sourceTable: 'sys_user',
      timeField: 'create_time',
    });
    expect(Number.isFinite(Number(newUsers.rows[0].value))).toBe(true);
  });

  it('new_users 按部门分组返回部门名，而不是 dept_id UUID', async () => {
    if (!dbAvailable) return;

    const { rows } = await runPreview(
      {
        key: 'new_users',
        sourceTable: 'sys_user',
        timeField: 'create_time',
      },
      'dept_id',
    );

    expect(rows.length).toBeGreaterThan(0);
    const uuidLike =
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    for (const row of rows) {
      expect(String(row.dimension)).not.toMatch(uuidLike);
    }
  });

  it('failed_logins（log）按部门分组同样返回部门名，子查询不带 status', async () => {
    if (!dbAvailable) return;

    const { built, rows } = await runPreview(
      {
        expression: 'COUNT(*) FILTER (WHERE status = 0)',
        key: 'failed_logins',
        sourceTable: 'sys_login_log',
        timeField: 'login_time',
      },
      'dept_id',
    );

    expect(built.sql).not.toContain('u.status');
    expect(rows.length).toBeGreaterThan(0);
    const uuidLike =
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    for (const row of rows) {
      expect(String(row.dimension)).not.toMatch(uuidLike);
    }
  });
});
