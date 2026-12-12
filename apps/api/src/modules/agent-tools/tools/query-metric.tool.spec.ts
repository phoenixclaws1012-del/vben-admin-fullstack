import type { ToolRunContext } from '../tool-context';

import { QueryMetricTool } from './query-metric.tool';

// ai 包是 ESM，测试里把 tool() 退化成恒等函数，直接拿到定义对象
jest.mock('ai', () => ({
  tool: (definition: unknown) => definition,
}));

/** 只填取数链路真正用到的字段 */
function createContext() {
  const context = {
    emitArtifact: jest.fn(),
    emitStage: jest.fn(),
    recordNumbers: jest.fn(),
    saveArtifact: jest.fn(async () => 'artifact-1'),
    scope: { all: true, deptIds: [], selfOnly: false, userId: 'u1' },
    timeZone: 'Asia/Shanghai',
    traceId: 'trace-1',
    user: { id: 'u1', name: 'Tester', username: 'tester' },
  };
  return { context, typed: context as unknown as ToolRunContext };
}

function createTool() {
  const catalog = {
    findByKey: jest.fn(async () => ({
      dimensions: ['dept_id'],
      expression: 'COUNT(*)',
      id: 'm1',
      key: 'new_users',
      name: '新增用户数',
      sourceTable: 'sys_user',
      timeField: 'create_time',
      unit: '人',
    })),
  };
  const readonlyQuery = { query: jest.fn() };
  const audit = { record: jest.fn(async (_payload: unknown) => undefined) };
  const tool = new QueryMetricTool(
    catalog as never,
    readonlyQuery as never,
    audit as never,
  );
  return { audit, catalog, readonlyQuery, tool };
}

/** 执行工具，跳过 AI SDK 的第二个参数 */
async function run(
  tool: QueryMetricTool,
  context: ToolRunContext,
  input: Record<string, unknown>,
) {
  // 测试里只关心 execute 的入参与返回，绕开 AI SDK 的泛型签名
  const built = tool.build(context, '查询指标') as unknown as {
    execute?: (input: unknown, options: unknown) => Promise<unknown>;
  };
  const execute = built.execute;
  if (!execute) throw new Error('工具未实现 execute');
  return execute(input, {});
}

describe('query_metric 披露控制', () => {
  it('总量涉及人数达标时正常返回', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query.mockResolvedValue([{ __subjects: 10, value: 12 }]);
    const { context, typed } = createContext();

    const result = await run(tool, typed, {
      from: '2026-12-01',
      key: 'new_users',
      to: '2026-12-07',
    });

    expect(result).toMatchObject({ suppressed: false, value: 12 });
    expect(context.recordNumbers).toHaveBeenCalledWith([12]);
  });

  it('总量涉及人数不足 5 人时返回 null 并说明原因', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query.mockResolvedValue([{ __subjects: 3, value: 3 }]);
    const { context, typed } = createContext();

    const result = await run(tool, typed, {
      from: '2026-12-01',
      key: 'new_users',
      to: '2026-12-07',
    });

    expect(result).toMatchObject({
      rowCount: 0,
      suppressed: true,
      value: null,
    });
    expect((result as { note: string }).note).toContain('少于 5 人');
    expect(context.recordNumbers).not.toHaveBeenCalled();
  });

  it('空窗口返回 0，不当作小样本抑制', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query.mockResolvedValue([{ __subjects: 0, value: 0 }]);
    const { context, typed } = createContext();

    const result = await run(tool, typed, {
      from: '2026-12-01',
      key: 'new_users',
      to: '2026-12-07',
    });

    expect(result).toMatchObject({ rowCount: 1, suppressed: false, value: 0 });
    expect(result).not.toHaveProperty('note');
    expect(context.recordNumbers).toHaveBeenCalledWith([0]);
  });

  it('分组查询隐藏小样本并做互补抑制，只把可见行写进 artifact', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query
      .mockResolvedValueOnce([{ __subjects: 30, value: 15 }])
      .mockResolvedValueOnce([
        { __subjects: 2, dimension: '一部', value: 1 },
        { __subjects: 10, dimension: '二部', value: 5 },
        { __subjects: 20, dimension: '三部', value: 9 },
      ]);
    const { context, typed } = createContext();

    const result = await run(tool, typed, {
      dimension: 'dept_id',
      from: '2026-12-01',
      key: 'new_users',
      to: '2026-12-07',
    });

    expect(result).toMatchObject({
      rowCount: 1,
      suppressed: true,
      suppressedCount: 2,
    });
    expect(context.recordNumbers).toHaveBeenCalledWith([9]);
    expect(context.saveArtifact).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          rows: [{ dimension: '三部', value: 9 }],
        }),
      }),
    );
    expect((result as { preview: unknown[] }).preview).toEqual([
      { dimension: '三部', value: 9 },
    ]);
  });

  it('所有分组都被隐藏时不落 artifact，只返回说明', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query
      .mockResolvedValueOnce([{ __subjects: 4, value: 4 }])
      .mockResolvedValueOnce([{ __subjects: 2, dimension: '一部', value: 1 }]);
    const { context, typed } = createContext();

    const result = await run(tool, typed, {
      dimension: 'dept_id',
      from: '2026-12-01',
      key: 'new_users',
      to: '2026-12-07',
    });

    expect(result).toMatchObject({
      rowCount: 0,
      suppressed: true,
      value: null,
    });
    expect(result).not.toHaveProperty('artifactId');
    expect(context.saveArtifact).not.toHaveBeenCalled();
    expect(context.emitArtifact).not.toHaveBeenCalled();
  });

  it('审计记录带范围指纹与抑制统计', async () => {
    const { audit, readonlyQuery, tool } = createTool();
    readonlyQuery.query
      .mockResolvedValueOnce([{ __subjects: 30, value: 15 }])
      .mockResolvedValueOnce([
        { __subjects: 2, dimension: '一部', value: 1 },
        { __subjects: 10, dimension: '二部', value: 5 },
      ]);
    const { typed } = createContext();

    await run(tool, typed, {
      dimension: 'dept_id',
      from: '2026-12-01',
      key: 'new_users',
      to: '2026-12-07',
    });

    const payload = audit.record.mock.calls[0]?.[0] as
      | undefined
      | { after: Record<string, unknown> };
    expect(payload?.after.scopeKey).toMatch(/^[\da-f]{16}$/);
    expect(payload?.after.suppressedCount).toBe(2);
    expect(payload?.after.totalSuppressed).toBe(false);
  });
});

describe('query_metric 时间序列与对比', () => {
  it('按日分桶，逐桶披露后落 artifact', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query.mockResolvedValue([
      { __subjects: 10, bucket: '2026-12-01', value: 3 },
      { __subjects: 12, bucket: '2026-12-02', value: 4 },
    ]);
    const { context, typed } = createContext();

    const result = await run(tool, typed, {
      from: '2026-12-01',
      grain: 'day',
      key: 'new_users',
      to: '2026-12-02',
    });

    expect(result).toMatchObject({
      grain: 'day',
      rowCount: 2,
      suppressed: false,
    });
    expect(context.saveArtifact).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          columns: ['bucket', 'value'],
          rows: [
            { bucket: '2026-12-01', value: 3 },
            { bucket: '2026-12-02', value: 4 },
          ],
        }),
      }),
    );
    expect(readonlyQuery.query).toHaveBeenCalledTimes(1);
  });

  it('上一周期对比返回差值与百分比，并写审计字段', async () => {
    const { audit, readonlyQuery, tool } = createTool();
    readonlyQuery.query
      .mockResolvedValueOnce([{ __subjects: 10, value: 12 }])
      .mockResolvedValueOnce([{ __subjects: 10, value: 10 }]);
    const { typed } = createContext();

    const result = await run(tool, typed, {
      comparison: 'previous_period',
      from: '2026-12-08',
      key: 'new_users',
      to: '2026-12-14',
    });

    expect(result).toMatchObject({
      comparison: {
        delta: 2,
        deltaPct: 20,
        label: '上一周期',
        previousValue: 10,
        suppressed: false,
      },
      value: 12,
    });
    const payload = audit.record.mock.calls[0]?.[0] as
      | undefined
      | { after: Record<string, unknown> };
    expect(payload?.after.comparison).toBe('previous_period');
    expect(payload?.after.grain).toBeNull();
  });

  it('对比窗口样本不足时不返回差值，避免反推', async () => {
    const { readonlyQuery, tool } = createTool();
    readonlyQuery.query
      .mockResolvedValueOnce([{ __subjects: 10, value: 12 }])
      .mockResolvedValueOnce([{ __subjects: 3, value: 2 }]);
    const { typed } = createContext();

    const result = await run(tool, typed, {
      comparison: 'previous_period',
      from: '2026-12-08',
      key: 'new_users',
      to: '2026-12-14',
    });

    expect(result).toMatchObject({
      comparison: {
        delta: null,
        deltaPct: null,
        previousValue: null,
        suppressed: true,
      },
    });
  });

  it('粒度与维度、对比与分组互斥时直接返回错误', async () => {
    const { tool } = createTool();
    const { typed } = createContext();

    await expect(
      run(tool, typed, {
        dimension: 'dept_id',
        from: '2026-12-01',
        grain: 'day',
        key: 'new_users',
        to: '2026-12-07',
      }),
    ).resolves.toEqual({ error: '时间粒度与分组维度不能同时使用' });

    await expect(
      run(tool, typed, {
        comparison: 'previous_period',
        dimension: 'dept_id',
        from: '2026-12-01',
        key: 'new_users',
        to: '2026-12-07',
      }),
    ).resolves.toEqual({ error: '周期对比只支持不分组的总量查询' });
  });
});
