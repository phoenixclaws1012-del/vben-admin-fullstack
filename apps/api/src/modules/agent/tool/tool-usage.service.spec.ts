import { AgentToolUsageService } from './tool-usage.service';

/** 组装只 mock `query` 的服务实例 */
function createService(rows: unknown[]) {
  const query = jest.fn(async (_sql: string, _params: unknown[]) => rows);
  const service = new AgentToolUsageService({ query } as never);
  return { query, service };
}

describe('工具运行概况', () => {
  it('按 tool 前缀还原 key，并按调用次数倒序', async () => {
    const { service } = createService([
      {
        calls: 3,
        failed: 1,
        last_called_at: '2026-12-11T10:00:00.000Z',
        name: 'tool:search_metrics',
        p95_ms: '820.4',
        succeeded: 2,
      },
      {
        calls: 9,
        failed: 0,
        last_called_at: '2026-12-12T10:00:00.000Z',
        name: 'tool:query_metric',
        p95_ms: 1200,
        succeeded: 9,
      },
    ]);

    const result = await service.summary();

    expect(result.windowDays).toBe(7);
    expect(result.items.map((item) => item.key)).toEqual([
      'query_metric',
      'search_metrics',
    ]);
    expect(result.items[1]).toEqual({
      calls: 3,
      failed: 1,
      key: 'search_metrics',
      lastCalledAt: '2026-12-11T10:00:00.000Z',
      p95Ms: 820,
      succeeded: 2,
    });
  });

  it('没有完结调用时 P95 为 null，未调用过时最近时间为 null', async () => {
    const { service } = createService([
      {
        calls: 2,
        failed: 2,
        last_called_at: null,
        name: 'tool:clarify',
        p95_ms: null,
        succeeded: 0,
      },
    ]);

    const summary = await service.summary();
    const [item] = summary.items;
    expect(item.p95Ms).toBeNull();
    expect(item.lastCalledAt).toBeNull();
  });

  it('脏命名不统计，避免把非 tool 节点算进调用量', async () => {
    const { service } = createService([
      { calls: 1, failed: 0, name: 'llm', p95_ms: 1, succeeded: 1 },
      { calls: 1, failed: 0, name: 'tool:', p95_ms: 1, succeeded: 1 },
      { calls: 1, failed: 0, name: 'tool:clarify', p95_ms: 1, succeeded: 1 },
    ]);

    const { items } = await service.summary();
    expect(items.map((item) => item.key)).toEqual(['clarify']);
  });

  it('窗口天数夹在 1–30，非法值回退默认 7 天', async () => {
    const { service } = createService([]);

    const upper = await service.summary(99);
    const zero = await service.summary(0);
    const invalid = await service.summary(Number.NaN);

    expect(upper.windowDays).toBe(30);
    expect(zero.windowDays).toBe(7);
    expect(invalid.windowDays).toBe(7);
  });

  it('只扫窗口内的 tool span，时间下界随窗口变化', async () => {
    const { query, service } = createService([]);
    const before = Date.now();

    await service.summary(1);

    const [sql, params] = query.mock.calls[0] as [string, Date[]];
    const since = params[0];
    expect(sql).toContain("type = 'tool'");
    expect(sql).toContain('percentile_cont(0.95)');
    expect(before - since.getTime()).toBeGreaterThanOrEqual(
      24 * 60 * 60 * 1000 - 1000,
    );
  });
});
