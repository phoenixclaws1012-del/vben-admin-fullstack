import type { AgentRunEntity } from '../entities/agent-run.entity';
import type { RawRunSummary } from './trace.service';

import { Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';

import { AgentSpanEntity } from '../entities/agent-span.entity';
import { CSV_BOM, CSV_COLUMNS } from './run-export.util';
import { AgentTraceService } from './trace.service';

/** 链式 QueryBuilder mock 形状（列表/计数路径） */
interface RunQbMock {
  andWhere: jest.Mock;
  getCount: jest.Mock;
  getMany: jest.Mock;
  orderBy: jest.Mock;
  skip: jest.Mock;
  take: jest.Mock;
  where: jest.Mock;
}

/** 失败 span 计数 QueryBuilder mock 形状 */
interface SpanCountQb {
  addSelect: jest.Mock;
  andWhere: jest.Mock;
  getRawMany: jest.Mock;
  groupBy: jest.Mock;
  select: jest.Mock;
  where: jest.Mock;
}

/** EXISTS 子查询最小 QueryBuilder mock 形状 */
interface SubQb {
  andWhere: jest.Mock;
  from: jest.Mock;
  select: jest.Mock;
  where: jest.Mock;
}

/** 构造一次聚合用的 QueryBuilder mock */
function createAggregateQb(row: RawRunSummary): QbMock {
  const qb: QbMock = {
    addSelect: jest.fn(() => qb),
    getRawOne: jest.fn(async () => row),
    select: jest.fn(() => qb),
    where: jest.fn(() => qb),
  };
  return qb;
}

/** 构造一条可链式调用的 QueryBuilder mock，并捕获 where 与聚合表达式 */
interface QbMock {
  addSelect: jest.Mock;
  getRawOne: jest.Mock;
  select: jest.Mock;
  where: jest.Mock;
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

/** 造一条最小 run 实体 */
function makeRun(overrides: Partial<AgentRunEntity>): AgentRunEntity {
  return {
    agentKey: 'statistics',
    agentVersion: 2,
    cost: '0.008120',
    createdAt: new Date('2026-01-15T10:00:00.000Z'),
    degraded: false,
    errorCode: null,
    finishedAt: null,
    id: 'r1',
    inputTokens: 3120,
    latencyMs: 1830,
    model: 'standard-chat',
    outputTokens: 210,
    sessionId: 's1',
    status: 'succeeded',
    userId: 'u1',
    ...overrides,
  };
}

describe('agentTraceService', () => {
  let runs: {
    createQueryBuilder: jest.Mock;
    findAndCount: jest.Mock;
    update: jest.Mock;
  };
  let spans: {
    createQueryBuilder: jest.Mock;
    findOne: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
  };
  let service: AgentTraceService;
  let aggregateQb: QbMock;

  beforeEach(() => {
    aggregateQb = createAggregateQb(emptyRow);
    runs = {
      createQueryBuilder: jest.fn(() => aggregateQb),
      findAndCount: jest.fn(),
      update: jest.fn(),
    };
    spans = {
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
    };
    service = new AgentTraceService(runs as never, spans as never);
  });

  describe('finishRun 与在途 span 收敛', () => {
    it('finishRun 写入 finishedAt；stopped 时一并把 running span 置 stopped 并补 endedAt', async () => {
      await service.finishRun({
        cost: 0,
        degraded: false,
        latencyMs: 10,
        runId: 'r1',
        status: 'stopped',
      });

      expect(runs.update).toHaveBeenCalledWith(
        'r1',
        expect.objectContaining({
          finishedAt: expect.any(Date),
          status: 'stopped',
        }),
      );
      expect(spans.update).toHaveBeenCalledWith(
        { runId: 'r1', status: 'running' },
        { endedAt: expect.any(Date), status: 'stopped' },
      );
    });

    it('finishRun 非 stopped（failed/succeeded）不动 span', async () => {
      await service.finishRun({
        cost: 0,
        degraded: false,
        latencyMs: 10,
        runId: 'r1',
        status: 'failed',
      });

      expect(spans.update).not.toHaveBeenCalled();
    });

    it('stopRunningSpans 把指定 run 的 running span 置 stopped 并补 endedAt', async () => {
      await service.stopRunningSpans('r1');

      expect(spans.update).toHaveBeenCalledWith(
        { runId: 'r1', status: 'running' },
        { endedAt: expect.any(Date), status: 'stopped' },
      );
    });
  });

  describe('listRuns', () => {
    /** 造列表 QueryBuilder，并把实体行交给 getMany */
    function createListQb(rows: AgentRunEntity[], total: number): RunQbMock {
      const qb: RunQbMock = {
        andWhere: jest.fn(() => qb),
        getCount: jest.fn(async () => total),
        getMany: jest.fn(async () => rows),
        orderBy: jest.fn(() => qb),
        skip: jest.fn(() => qb),
        take: jest.fn(() => qb),
        where: jest.fn(() => qb),
      };
      runs.createQueryBuilder.mockReturnValue(qb);
      return qb;
    }

    /** 造失败 span 计数的 QueryBuilder */
    function createSpanCountQb(rows: { cnt: string; runId: string }[]) {
      const qb: SpanCountQb = {
        addSelect: jest.fn(() => qb),
        andWhere: jest.fn(() => qb),
        getRawMany: jest.fn(async () => rows),
        groupBy: jest.fn(() => qb),
        select: jest.fn(() => qb),
        where: jest.fn(() => qb),
      };
      spans.createQueryBuilder.mockReturnValue(qb);
      return qb;
    }

    it('无筛选时仅按 userId 过滤、createdAt DESC、按分页 skip/take，total 来自 getCount', async () => {
      const row = makeRun({ id: 'r1' });
      const qb = createListQb([row], 1);
      createSpanCountQb([]);

      const result = await service.listRuns('u-1', 1, 20);

      expect(qb.where).toHaveBeenCalledWith({ userId: 'u-1' });
      expect(qb.orderBy).toHaveBeenCalledWith('run.createdAt', 'DESC');
      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(20);
      expect(result.total).toBe(1);
      expect(result.items[0].failedSpanCount).toBe(0);
      expect(result.items[0].id).toBe('r1');
    });

    it('把 agentKey、status 与时间区间条件正确传给 QueryBuilder', async () => {
      const row = makeRun({ id: 'r1' });
      const qb = createListQb([row], 1);
      createSpanCountQb([]);

      await service.listRuns('u-1', 2, 10, {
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
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
    });

    it('单边时间区间使用 >= / <= 操作符', async () => {
      const qb = createListQb([], 0);
      createSpanCountQb([]);

      await service.listRuns('u-1', 1, 20, {
        startTime: '2026-01-01T00:00:00.000Z',
      });
      const [[first]] = qb.where.mock.calls;
      expect(first.createdAt).toEqual(
        MoreThanOrEqual(new Date('2026-01-01T00:00:00.000Z')),
      );

      qb.where.mockClear();
      await service.listRuns('u-1', 1, 20, {
        endTime: '2026-01-31T23:59:59.999Z',
      });
      const [[second]] = qb.where.mock.calls;
      expect(second.createdAt).toEqual(
        LessThanOrEqual(new Date('2026-01-31T23:59:59.999Z')),
      );
    });

    it('failedSpanOnly 追加 EXISTS 子查询过滤', async () => {
      const row = makeRun({ id: 'r1' });
      const qb = createListQb([row], 1);
      createSpanCountQb([]);

      await service.listRuns('u-1', 1, 20, { failedSpanOnly: true });

      expect(qb.andWhere).toHaveBeenCalledTimes(1);
      const [callback] = qb.andWhere.mock.calls[0];
      const subQb: SubQb = {
        andWhere: jest.fn(() => subQb),
        from: jest.fn(() => subQb),
        select: jest.fn(() => subQb),
        where: jest.fn(() => subQb),
      };
      callback(subQb);
      expect(subQb.select).toHaveBeenCalledWith('1');
      expect(subQb.from).toHaveBeenCalledWith(AgentSpanEntity, 'failedSpan');
      expect(subQb.where).toHaveBeenCalledWith('failedSpan.runId = run.id');
      expect(subQb.andWhere).toHaveBeenCalledWith(
        "failedSpan.status = 'failed'",
      );
    });

    it('failedSpanCount 按失败 span 聚合结果映射，未命中的 run 记 0', async () => {
      const rows = [makeRun({ id: 'r1' }), makeRun({ id: 'r2' })];
      createListQb(rows, 2);
      createSpanCountQb([{ cnt: '2', runId: 'r1' }]);

      const result = await service.listRuns('u-1', 1, 20);

      expect(result.items[0].failedSpanCount).toBe(2);
      expect(result.items[1].failedSpanCount).toBe(0);
    });
  });

  describe('summarizeRuns', () => {
    function aggregateExpressions(): string[] {
      return [
        aggregateQb.select.mock.calls.map(
          (call: unknown[]) => call[0] as string,
        ),
        aggregateQb.addSelect.mock.calls.map(
          (call: unknown[]) => call[0] as string,
        ),
      ].flat();
    }

    it('无筛选时 where 仅按 userId，聚合在数据库侧完成（不取回行）', async () => {
      await service.summarizeRuns('u-1', {});

      expect(runs.createQueryBuilder).toHaveBeenCalledWith('run');
      expect(aggregateQb.where).toHaveBeenCalledWith({ userId: 'u-1' });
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

      const [[where]] = aggregateQb.where.mock.calls;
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
      aggregateQb.getRawOne.mockResolvedValue({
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
      aggregateQb.getRawOne.mockResolvedValue({
        ...emptyRow,
        running: 1,
        stopped: 1,
        total: 2,
      });

      const summary = await service.summarizeRuns('u-1', {});

      expect(summary.successRate).toBeNull();
    });

    it('平均耗时只统计 latencyMs 非空的记录；无有效记录时为 null', async () => {
      aggregateQb.getRawOne.mockResolvedValue({
        ...emptyRow,
        avgLatencyMs: 200,
        total: 2,
      });
      const summary = await service.summarizeRuns('u-1', {});
      expect(summary.avgLatencyMs).toBe(200);

      aggregateQb.getRawOne.mockResolvedValue({
        ...emptyRow,
        avgLatencyMs: null,
        total: 1,
      });
      const emptyLatency = await service.summarizeRuns('u-1', {});
      expect(emptyLatency.avgLatencyMs).toBeNull();
    });

    it('成本与 token 按当前筛选范围求和', async () => {
      aggregateQb.getRawOne.mockResolvedValue({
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

  describe('streamExportRuns', () => {
    it('筛选条件透传到 applyFilter，先写 BOM 表头再写数据行，最后结束响应', async () => {
      const row = makeRun({ id: 'r1' });
      const getMany = jest
        .fn()
        .mockResolvedValueOnce([row])
        .mockResolvedValue([]);
      const qb: RunQbMock = {
        andWhere: jest.fn(() => qb),
        getCount: jest.fn(),
        getMany,
        orderBy: jest.fn(() => qb),
        skip: jest.fn(() => qb),
        take: jest.fn(() => qb),
        where: jest.fn(() => qb),
      };
      runs.createQueryBuilder.mockReturnValue(qb);

      const writes: string[] = [];
      const response = {
        end: jest.fn(),
        write: jest.fn((chunk: string) => {
          writes.push(chunk);
        }),
      };

      await service.streamExportRuns(
        'u-1',
        { agentKey: 'statistics', failedSpanOnly: true },
        response as never,
      );

      expect(qb.where).toHaveBeenCalledWith({
        agentKey: 'statistics',
        userId: 'u-1',
      });
      expect(qb.andWhere).toHaveBeenCalledTimes(1);
      expect(writes[0].startsWith(CSV_BOM)).toBe(true);
      expect(writes[0]).toContain(CSV_COLUMNS.join(','));
      // 第一批数据行 + 表头，共两次写入
      expect(writes).toHaveLength(2);
      expect(response.end).toHaveBeenCalled();
    });
  });
});
