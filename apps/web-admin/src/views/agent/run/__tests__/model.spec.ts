import type { AgentApi } from '#/api/agent';

import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';

import {
  buildRunParams,
  buildRunQuery,
  buildSummaryCards,
  formatRate,
  formatTime,
  shortId,
  toAgentOptions,
} from '../model';

describe('buildRunQuery', () => {
  it('时间区间转 startTime / endTime，空字段不下发', () => {
    const query = buildRunQuery({
      range: [dayjs('2026-12-01'), dayjs('2026-12-02')],
    });
    expect(query.startTime).toBeTruthy();
    expect(query.endTime).toBeTruthy();
    expect(query.agentKey).toBeUndefined();
    expect(query.failedSpanOnly).toBeUndefined();
  });

  it('筛选值透传', () => {
    const query = buildRunQuery({
      agentKey: 'hr',
      failedSpanOnly: true,
      status: 'failed',
    });
    expect(query.agentKey).toBe('hr');
    expect(query.failedSpanOnly).toBe(true);
    expect(query.status).toBe('failed');
  });
});

describe('buildRunParams', () => {
  it('追加分页参数且不覆盖筛选', () => {
    const params = buildRunParams(
      { agentKey: 'hr' },
      { currentPage: 2, pageSize: 20 },
    );
    expect(params).toMatchObject({
      agentKey: 'hr',
      page: 2,
      pageSize: 20,
    });
  });
});

describe('toAgentOptions', () => {
  it('同一 key 只保留一个版本', () => {
    const options = toAgentOptions([
      { key: 'hr', name: '人事', version: 2 },
      { key: 'hr', name: '人事', version: 1 },
      { key: 'ops', name: '运维', version: 1 },
    ] as AgentApi.Definition[]);
    expect(options.map((item) => item.value)).toEqual(['hr', 'ops']);
    expect(options[0]?.label).toBe('人事（hr）');
  });
});

describe('格式化', () => {
  it('时间与空值', () => {
    expect(formatTime('')).toBe('—');
    expect(formatTime('2026-12-12T02:00:00.000Z')).not.toBe('—');
  });

  it('比率百分比与空值', () => {
    expect(formatRate(0.5)).toBe('50.0%');
    expect(formatRate(null)).toBe('—');
  });

  it('短 ID 超过 8 位截断', () => {
    expect(shortId('12345678')).toBe('12345678');
    expect(shortId('123456789')).toBe('12345678…');
  });
});

describe('buildSummaryCards', () => {
  it('无汇总时全部显示破折号', () => {
    const cards = buildSummaryCards(null);
    expect(cards.map((item) => item.value)).toEqual([
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
    ]);
  });

  it('有汇总时带总数、成功率与成本', () => {
    const cards = buildSummaryCards({
      avgLatencyMs: 800,
      failed: 0,
      inputTokens: 100,
      outputTokens: 50,
      running: 0,
      stopped: 0,
      succeeded: 1,
      successRate: 0.5,
      total: 3,
      totalCost: 0.0123,
    });
    expect(cards[0]?.value).toBe(3);
    expect(cards[1]?.value).toBe('50.0%');
    expect(cards[2]?.value).toBe('800 ms');
    expect(cards[3]?.value).toBe('¥0.0123');
  });
});
