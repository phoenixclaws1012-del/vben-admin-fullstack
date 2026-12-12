import type { AgentRunEntity } from '../entities/agent-run.entity';

import {
  CRLF,
  CSV_BOM,
  CSV_COLUMNS,
  escapeCsvField,
  formatExportFilename,
  toExportRow,
  toRunExportCsvLine,
} from './run-export.util';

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

describe('csv 转义', () => {
  it('普通文本原样返回', () => {
    expect(escapeCsvField('hello')).toBe('hello');
  });

  it('含逗号时用双引号包裹', () => {
    expect(escapeCsvField('a,b')).toBe('"a,b"');
  });

  it('含双引号时包裹并把内部引号翻倍', () => {
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
  });

  it('含换行/回车时用双引号包裹', () => {
    expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvField('a\rb')).toBe('"a\rb"');
  });
});

describe('导出列与行映射', () => {
  it('列顺序固定为约定的 12 列', () => {
    expect([...CSV_COLUMNS]).toEqual([
      'runId',
      'sessionId',
      'agentKey',
      'version',
      'status',
      'startedAt',
      'finishedAt',
      'latencyMs',
      'inputTokens',
      'outputTokens',
      'cost',
      'errorCode',
    ]);
  });

  it('startedAt 取 createdAt ISO，finishedAt 由 createdAt + latencyMs 推导', () => {
    const row = makeRun({
      createdAt: new Date('2026-01-15T10:00:00.000Z'),
      latencyMs: 1830,
    });
    const fields = toExportRow(row);

    expect(fields[5]).toBe('2026-01-15T10:00:00.000Z');
    expect(fields[6]).toBe('2026-01-15T10:00:01.830Z');
    expect(fields[7]).toBe('1830');
  });

  it('finishedAt 优先取真实 finished_at，不回退 latencyMs 推导', () => {
    const row = makeRun({
      finishedAt: new Date('2026-01-15T10:05:00.000Z'),
      latencyMs: 1830,
    });
    const fields = toExportRow(row);

    expect(fields[6]).toBe('2026-01-15T10:05:00.000Z');
  });

  it('没有 finishedAt 时回退 createdAt + latencyMs 推导', () => {
    const row = makeRun({
      createdAt: new Date('2026-01-15T10:00:00.000Z'),
      finishedAt: null,
      latencyMs: 1830,
    });
    const fields = toExportRow(row);

    expect(fields[6]).toBe('2026-01-15T10:00:01.830Z');
  });

  it('finishedAt 与 latencyMs 都为空时 finishedAt 留空', () => {
    const row = makeRun({ finishedAt: null, latencyMs: null });
    const fields = toExportRow(row);

    expect(fields[6]).toBe('');
    expect(fields[7]).toBe('');
  });

  it('cost 保留 6 位小数，errorCode 为空串', () => {
    const row = makeRun({ cost: '0.35', errorCode: null });
    const fields = toExportRow(row);

    expect(fields[10]).toBe('0.350000');
    expect(fields[11]).toBe('');
  });

  it('errorCode 原样带出，缺失成本按 0 保留 6 位', () => {
    const row = makeRun({ cost: '0', errorCode: 'UNAVAILABLE' });
    const fields = toExportRow(row);

    expect(fields[10]).toBe('0.000000');
    expect(fields[11]).toBe('UNAVAILABLE');
  });

  it('整行按 RFC4180 转义并带 CRLF 行尾', () => {
    const row = makeRun({
      agentKey: 'a,b',
      errorCode: 'x"y',
      id: 'r,1',
      sessionId: 's\n1',
    });
    const line = toRunExportCsvLine(row);

    expect(line.endsWith(CRLF)).toBe(true);
    expect(line).toContain('"r,1"');
    expect(line).toContain('"s\n1"');
    expect(line).toContain('"a,b"');
    expect(line).toContain('"x""y"');
  });

  it('bom 为 UTF-8 字节头', () => {
    expect(CSV_BOM).toBe('﻿');
  });
});

describe('文件名', () => {
  it('格式为 agent-runs-YYYYMMDD-HHmm.csv', () => {
    const filename = formatExportFilename(new Date('2026-12-11T01:30:00'));
    expect(filename).toBe('agent-runs-20261211-0130.csv');
  });
});
