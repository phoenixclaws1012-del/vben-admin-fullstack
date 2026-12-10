import type { RawRunSummary } from './trace.service';

import { Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';

import { AgentTraceService } from './trace.service';

/** 链式 QueryBuilder mock 形状 */
interface QbMock {
  addSelect: jest.Mock;
  getRawOne: jest.Mock;
  select: jest.Mock;
  where: jest.Mock;
}

/** 构造一条可链式调用的 QueryBuilder mock，并捕获 where 与聚合表达式 */
function createQb(row: RawRunSummary): QbMock {
  const qb: QbMock = {
    addSelect: jest.fn(() => qb),
    getRawOne: jest.fn(async () => row),
    select: jest.fn(() => qb),
    where: jest.fn(() => qb),
  };
  return qb;
}

const emptyRow: RawRunSummary = {
  avgLatencyMs: null,
  failed: 0,
  inputTokens: 0,
  outputTokens: 0,
  running: 0,
  stopped: 0,
  succeeded: 0,
  total: 0,
  totalCost: 0,
};

describe('agentTraceService', () => {
  let runs: {
    createQueryBuilder: jest.Mock;
    findAndCount: jest.Mock;
  };
  let spans: { insert: jest.Mock };
  let service: AgentTraceService;
  let qb: ReturnType<typeof createQb>;

  beforeEach(() => {
    qb = createQb(emptyRow);
    runs = {
      createQueryBuilder: jest.fn(() => qb),
      findAndCount: jest.fn(),
    };
    spans = { insert: jest.fn() };
    service = new AgentTraceService(runs as never, spans as never);
  });

  describe('listRuns', () => {
    it('无筛选时与原逻辑一致：仅按 userId 过滤、createdAt DESC、默认分页', async () => {
      runs.findAndCount.mockResolvedValue([[], 0]);

      await service.listRuns('u-1', 1, 20);

      expect(runs.findAndCount).toHaveBeenCalledWith({
        order: { createdAt: 'DESC' },
        skip: 0,
        take: 20,
        where: { userId: 'u-1' },
      });
    });

    it('把 agentKey、status 与时间区间条件正确传给 repository', async () => {
      runs.findAndCount.mockResolvedValue([[], 0]);

      await service.listRuns('u-1', 2, 10, {
        agentKey: 'statistics',
        endTime: '2026-01-31T23:59:59.999Z',
        startTime: '2026-01-01T00:00:00.000Z',
        status: 'failed',
      });

      const [[call]] = runs.findAndCount.mock.calls;
      expect(call.where).toMatchObject({
        agentKey: 'statistics',
        status: 'failed',
        userId: 'u-1',
      });
      expect(call.where.createdAt).toEqual(
        Between(
          new Date('2026-01-01T00:00:00.000Z'),
          new Date('2026-01-31T23:59:59.999Z'),
        ),
      );
      expect(call.skip).toBe(10);
      expect(call.take).toBe(10);
    });

    it('单边时间区间使用 >= / <= 操作符', async () => {
      runs.findAndCount.mockResolvedValue([[], 0]);

      await service.listRuns('u-1', 1, 20, {
        startTime: '2026-01-01T00:00:00.000Z',
      });
      const [[first]] = runs.findAndCount.mock.calls;
      expect(first.where.createdAt).toEqual(
        MoreThanOrEqual(new Date('2026-01-01T00:00:00.000Z')),
      );

      runs.findAndCount.mockClear();
      await service.listRuns('u-1', 1, 20, {
        endTime: '2026-01-31T23:59:59.999Z',
      });
      const [[second]] = runs.findAndCount.mock.calls;
      expect(second.where.createdAt).toEqual(
        LessThanOrEqual(new Date('2026-01-31T23:59:59.999Z')),
      );
    });
  });

  describe('summarizeRuns', () => {
    function aggregateExpressions(): string[] {
      return [
        qb.select.mock.calls.map((call: unknown[]) => call[0] as string),
        qb.addSelect.mock.calls.map((call: unknown[]) => call[0] as string),
      ].flat();
    }

    it('无筛选时 where 仅按 userId，聚合在数据库侧完成（不取回行）', async () => {
      await service.summarizeRuns('u-1', {});

      expect(runs.createQueryBuilder).toHaveBeenCalledWith('run');
      expect(qb.where).toHaveBeenCalledWith({ userId: 'u-1' });
      const expressions = aggregateExpressions();
      expect(expressions).toContain('COUNT(*)');
      expect(expressions).toContain('AVG(run.latencyMs)');
      expect(expressions.join(' ')).toContain('SUM(run.cost)');
      expect(expressions.join(' ')).toContain('SUM(run.inputTokens)');
      expect(expressions.join(' ')).toContain('SUM(run.outputTokens)');
    });

    it('agentKey、status 与时间区间条件与列表同口径传给 QueryBuilder', async () => {
      await service.summarizeRuns('u-1', {
        agentKey: 'statistics',
        endTime: '2026-01-31T23:59:59.999Z',
        startTime: '2026-01-01T00:00:00.000Z',
        status: 'failed',
      });

      const [[where]] = qb.where.mock.calls;
      expect(where).toMatchObject({
        agentKey: 'statistics',
        status: 'failed',
        userId: 'u-1',
      });
      expect(where.createdAt).toEqual(
        Between(
          new Date('2026-01-01T00:00:00.000Z'),
          new Date('2026-01-31T23:59:59.999Z'),
        ),
      );
    });

    it('running / stopped 不计入成功率分母，成功率 = succeeded / (succeeded + failed)', async () => {
      qb.getRawOne.mockResolvedValue({
        ...emptyRow,
        failed: 1,
        running: 1,
        stopped: 1,
        succeeded: 3,
        total: 6,
      });

      const summary = await service.summarizeRuns('u-1', {});

      expect(summary.total).toBe(6);
      expect(summary.succeeded).toBe(3);
      expect(summary.failed).toBe(1);
      expect(summary.stopped).toBe(1);
      expect(summary.running).toBe(1);
      expect(summary.successRate).toBeCloseTo(3 / 4);
    });

    it('分母为 0（没有已结束记录）时成功率返回 null', async () => {
      qb.getRawOne.mockResolvedValue({
        ...emptyRow,
        running: 1,
        stopped: 1,
        total: 2,
      });

      const summary = await service.summarizeRuns('u-1', {});

      expect(summary.successRate).toBeNull();
    });

    it('平均耗时只统计 latencyMs 非空的记录；无有效记录时为 null', async () => {
      qb.getRawOne.mockResolvedValue({
        ...emptyRow,
        avgLatencyMs: 200,
        total: 2,
      });
      const summary = await service.summarizeRuns('u-1', {});
      expect(summary.avgLatencyMs).toBe(200);

      qb.getRawOne.mockResolvedValue({
        ...emptyRow,
        avgLatencyMs: null,
        total: 1,
      });
      const emptyLatency = await service.summarizeRuns('u-1', {});
      expect(emptyLatency.avgLatencyMs).toBeNull();
    });

    it('成本与 token 按当前筛选范围求和', async () => {
      qb.getRawOne.mockResolvedValue({
        ...emptyRow,
        inputTokens: 30,
        outputTokens: 12,
        totalCost: '0.35',
      });

      const summary = await service.summarizeRuns('u-1', {
        agentKey: 'statistics',
      });

      expect(summary.totalCost).toBeCloseTo(0.35);
      expect(summary.inputTokens).toBe(30);
      expect(summary.outputTokens).toBe(12);
    });

    it('空结果时各计数为 0、成功率与平均耗时为 null', async () => {
      const summary = await service.summarizeRuns('u-1', {});

      expect(summary).toEqual({
        total: 0,
        succeeded: 0,
        failed: 0,
        stopped: 0,
        running: 0,
        successRate: null,
        avgLatencyMs: null,
        totalCost: 0,
        inputTokens: 0,
        outputTokens: 0,
      });
    });
  });
});
