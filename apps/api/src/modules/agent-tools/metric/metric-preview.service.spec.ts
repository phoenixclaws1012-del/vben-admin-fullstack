import type { AuthUser } from '../../../common/current-user.decorator';
import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';

import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  RequestTimeoutException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { MetricPreviewService } from './metric-preview.service';

const user: AuthUser = {
  deptId: null,
  id: 'u1',
  name: 'Tester',
  roles: [],
  username: 'tester',
};

const resolvedScope = {
  all: true,
  deptIds: [],
  selfOnly: false,
  userId: 'u1',
};

/** 只填试算用到的字段 */
function metric(): MetricDefinitionEntity {
  return {
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    id: 'm1',
    key: 'new_users',
    name: '新增用户数',
    sourceTable: 'sys_user',
    status: 1,
    synonyms: [],
    timeField: 'create_time',
    unit: '人',
  } as unknown as MetricDefinitionEntity;
}

function createPreviewService() {
  const repo = { findOne: jest.fn() };
  const dataScope = { resolve: jest.fn(async () => resolvedScope) };
  const readonlyQuery = {
    query: jest.fn(),
    queryWithColumns: jest.fn<
      Promise<{ columns: string[]; rows: Record<string, unknown>[] }>,
      []
    >(async () => ({
      columns: ['value', 'dimension', '__subjects'],
      rows: [{ __subjects: 10, dimension: 'd1', value: 3 }],
    })),
  };
  const service = new MetricPreviewService(
    repo as never,
    dataScope as never,
    readonlyQuery as never,
  );
  return { dataScope, readonlyQuery, repo, service };
}

describe('metricPreviewService 指标试算', () => {
  it('指标不存在返回 404「指标不存在」', async () => {
    const { repo, service } = createPreviewService();
    repo.findOne.mockResolvedValue(null);

    await expect(
      service.preview('missing', user, {
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.preview('missing', user, {
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    ).rejects.toThrow('指标不存在');
  });

  it('from 晚于 to 返回 400', async () => {
    const { repo, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await expect(
      service.preview('m1', user, { from: '2026-12-07', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('日期不是 YYYY-MM-DD（含非法日历日期）返回 400', async () => {
    const { repo, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await expect(
      service.preview('m1', user, { from: '2026/12/01', to: '2026-12-07' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.preview('m1', user, { from: '2026-13-99', to: '2026-12-07' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('维度不在指标 dimensions 里返回 400', async () => {
    const { repo, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await expect(
      service.preview('m1', user, {
        dimension: 'username',
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    ).rejects.toThrow('维度 username 不属于该指标');
  });

  it('指标表达式未过白名单返回 422，复用断言文案', async () => {
    const { repo, service } = createPreviewService();
    const broken = metric();
    broken.expression = 'DROP TABLE sys_user';
    repo.findOne.mockResolvedValue(broken);

    await expect(
      service.preview('m1', user, { from: '2026-12-01', to: '2026-12-07' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('成功时返回列名、行与 rowCount，limit 20 生效，单次超时 3 秒', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    const result = await service.preview('m1', user, {
      dimension: 'dept_id',
      from: '2026-12-01',
      to: '2026-12-07',
    });

    expect(result.columns).toEqual(['value', 'dimension']);
    expect(result.rows).toEqual([{ dimension: 'd1', value: 3 }]);
    expect(result.rowCount).toBe(1);
    expect(result.suppressedCount).toBe(0);
    expect(result.note).toBeUndefined();

    const calls = readonlyQuery.queryWithColumns.mock.calls as unknown[][];
    const [sql = '', params = [], timeoutMs] = calls[0] ?? [];
    expect(sql).toMatch(/LIMIT 20\b/);
    expect(timeoutMs).toBe(3000);
    expect((params as unknown[]).length).toBeGreaterThan(0);
  });

  it('合法 IANA 时区透传到 SQL 的时区参数', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await service.preview('m1', user, {
      from: '2026-12-01',
      timezone: 'America/New_York',
      to: '2026-12-07',
    });

    const calls = readonlyQuery.queryWithColumns.mock.calls as unknown[][];
    const params = ((calls[0] ?? [])[1] ?? []) as unknown[];
    expect(params[2]).toBe('America/New_York');
  });

  it('非法时区或缺省一律回退 Asia/Shanghai，不报错', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await service.preview('m1', user, {
      from: '2026-12-01',
      timezone: 'Mars/Phobos',
      to: '2026-12-07',
    });
    let calls = readonlyQuery.queryWithColumns.mock.calls as unknown[][];
    let params = ((calls[0] ?? [])[1] ?? []) as unknown[];
    expect(params[2]).toBe('Asia/Shanghai');

    await service.preview('m1', user, { from: '2026-12-01', to: '2026-12-07' });
    calls = readonlyQuery.queryWithColumns.mock.calls;
    params = ((calls[1] ?? [])[1] ?? []) as unknown[];
    expect(params[2]).toBe('Asia/Shanghai');
  });

  it('0 行时 rowCount 为 0', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value'],
      rows: [],
    });

    const result = await service.preview('m1', user, {
      from: '2026-12-01',
      to: '2026-12-07',
    });

    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);
  });

  it('绝不接收用户 SQL：入参只取日期与维度，查询 SQL 由 builder 拼出', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await service.preview('m1', user, {
      from: '2026-12-01',
      to: '2026-12-07',
      // @ts-expect-error 契约外的 sql 字段应当被忽略
      sql: 'SELECT * FROM sys_user',
    });

    const [sql = ''] = readonlyQuery.queryWithColumns.mock.calls[0];
    expect(sql).not.toContain('SELECT * FROM sys_user');
    expect(sql.trim().toLowerCase().startsWith('select')).toBe(true);
  });

  it('空窗口的单行 0 不按小样本隐藏', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value', '__subjects'],
      rows: [{ __subjects: 0, value: 0 }],
    });

    const result = await service.preview('m1', user, {
      from: '2026-12-01',
      to: '2026-12-07',
    });

    expect(result.rowCount).toBe(1);
    expect(result.suppressedCount).toBe(0);
    expect(result.rows).toEqual([{ value: 0 }]);
  });

  it('分组主体数不足 5 人时隐藏该行并给出说明', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value', 'dimension', '__subjects'],
      rows: [{ __subjects: 2, dimension: 'd1', value: 3 }],
    });

    const result = await service.preview('m1', user, {
      dimension: 'dept_id',
      from: '2026-12-01',
      to: '2026-12-07',
    });

    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);
    expect(result.suppressedCount).toBe(1);
    expect(result.note).toContain('少于 5 人');
  });

  it('只隐藏一个分组时做互补抑制，避免用总量反推', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value', 'dimension', '__subjects'],
      rows: [
        { __subjects: 2, dimension: 'd1', value: 1 },
        { __subjects: 10, dimension: 'd2', value: 5 },
        { __subjects: 20, dimension: 'd3', value: 9 },
      ],
    });

    const result = await service.preview('m1', user, {
      dimension: 'dept_id',
      from: '2026-12-01',
      to: '2026-12-07',
    });

    // d1 因样本不足隐藏，再补藏最小的可见分组 d2
    expect(result.rows).toEqual([{ dimension: 'd3', value: 9 }]);
    expect(result.suppressedCount).toBe(2);
  });

  it('按周拆时间序列时返回 bucket 列与 grain', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value', 'bucket', '__subjects'],
      rows: [
        { __subjects: 10, bucket: '2026-11-30', value: 3 },
        { __subjects: 12, bucket: '2026-12-07', value: 4 },
      ],
    });

    const result = await service.preview('m1', user, {
      from: '2026-12-01',
      grain: 'week',
      to: '2026-12-07',
    });

    expect(result.grain).toBe('week');
    expect(result.rows).toHaveLength(2);
    const [sql = ''] = readonlyQuery.queryWithColumns.mock.calls[0];
    expect(sql).toContain("date_trunc('week'");
    expect(sql).toContain('ORDER BY bucket ASC');
  });

  it('总量与上一周期对比返回差值与百分比', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value', '__subjects'],
      rows: [{ __subjects: 10, value: 12 }],
    });
    readonlyQuery.query.mockResolvedValue([{ __subjects: 10, value: 10 }]);

    const result = await service.preview('m1', user, {
      comparison: 'previous_period',
      from: '2026-12-08',
      to: '2026-12-14',
    });

    expect(result.comparison).toEqual(
      expect.objectContaining({
        delta: 2,
        deltaPct: 20,
        label: '上一周期',
        previousValue: 10,
        suppressed: false,
      }),
    );
    expect(readonlyQuery.query).toHaveBeenCalledTimes(1);
  });

  it('对比窗口样本不足时只返回 suppressed，不返回可反推的值', async () => {
    const { repo, readonlyQuery, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());
    readonlyQuery.queryWithColumns.mockResolvedValue({
      columns: ['value', '__subjects'],
      rows: [{ __subjects: 10, value: 12 }],
    });
    readonlyQuery.query.mockResolvedValue([{ __subjects: 3, value: 2 }]);

    const result = await service.preview('m1', user, {
      comparison: 'previous_period',
      from: '2026-12-08',
      to: '2026-12-14',
    });

    expect(result.comparison).toEqual(
      expect.objectContaining({
        delta: null,
        deltaPct: null,
        previousValue: null,
        suppressed: true,
      }),
    );
  });

  it('粒度与维度、对比与分组互斥时返回 400', async () => {
    const { repo, service } = createPreviewService();
    repo.findOne.mockResolvedValue(metric());

    await expect(
      service.preview('m1', user, {
        dimension: 'dept_id',
        from: '2026-12-01',
        grain: 'day',
        to: '2026-12-07',
      }),
    ).rejects.toThrow('时间粒度与分组维度不能同时使用');

    await expect(
      service.preview('m1', user, {
        comparison: 'previous_period',
        dimension: 'dept_id',
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    ).rejects.toThrow('周期对比只支持不分组的总量查询');
  });

  describe('pg 错误码映射', () => {
    const { service } = createPreviewService();

    it('42P01 数据表不存在 → 422', () => {
      const error = service.mapQueryError({ code: '42P01' });
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.message).toBe('数据表不存在');
    });

    it('42703 字段不存在 → 422', () => {
      const error = service.mapQueryError({ code: '42703' });
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.message).toBe('字段不存在');
    });

    it('57014 查询超时（3 秒）→ 408', () => {
      const error = service.mapQueryError({ code: '57014' });
      expect(error).toBeInstanceOf(RequestTimeoutException);
      expect(error.message).toBe('查询超时（3 秒）');
    });

    it('42501 无查询权限 → 403', () => {
      const error = service.mapQueryError({ code: '42501' });
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error.message).toBe('无查询权限');
    });

    it('其它错误统一兜底文案 → 500，不透出原始信息', () => {
      const error = service.mapQueryError({
        code: 'XX000',
        message: 'connection refused host=db secret=xxx',
      });
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect(error.message).toBe('试算失败，请检查指标配置');
      expect(error.message).not.toContain('secret');
      expect(error.message).not.toContain('connection refused');
    });

    it('兼容驱动包装层的错误码', () => {
      const error = service.mapQueryError({
        driverError: { code: '42P01' },
      });
      expect(error).toBeInstanceOf(UnprocessableEntityException);
    });
  });
});
