import type { AgentApi } from '#/api/agent';

import { describe, expect, it } from 'vitest';

import {
  capabilityKeys,
  extractReferenceReferences,
  formatPrice,
  formatTokenCount,
  modelsCountByProvider,
} from '../model';

function model(overrides: Partial<AgentApi.Model> = {}): AgentApi.Model {
  return {
    capabilities: {},
    contextWindow: 32_000,
    id: 'm-1',
    key: 'glm-4',
    maxOutput: 4096,
    modelId: 'glm-4',
    priceCachedIn: 0,
    priceIn: 1,
    priceOut: 2,
    providerCode: 'zhipu',
    providerId: 'p-1',
    status: 1,
    ...overrides,
  };
}

describe('formatTokenCount', () => {
  it('千与百万 token 边界，保留两位小数', () => {
    expect(formatTokenCount(1024)).toBe('1K');
    expect(formatTokenCount(32_768)).toBe('32K');
    expect(formatTokenCount(1024 * 1024)).toBe('1M');
    expect(formatTokenCount(1_572_864)).toBe('1.5M');
  });

  it('空值按 0 处理', () => {
    expect(formatTokenCount()).toBe('0K');
  });
});

describe('formatPrice', () => {
  it('空值与非法值显示破折号，数值保留两位', () => {
    expect(formatPrice(null)).toBe('—');
    expect(formatPrice(undefined)).toBe('—');
    expect(formatPrice(Number.NaN)).toBe('—');
    expect(formatPrice(1.5)).toBe('1.50');
  });
});

describe('capabilityKeys', () => {
  it('只取启用中的能力', () => {
    expect(
      capabilityKeys(
        model({ capabilities: { toolCall: true, vision: false } }),
      ),
    ).toEqual(['toolCall']);
  });
});

describe('extractReferenceReferences', () => {
  it('422 返回逐版本清单，非 422 返回 null', () => {
    const refs = extractReferenceReferences({
      response: {
        data: { details: { agents: [{ key: 'hr', version: 2 }] } },
        status: 422,
      },
    });
    expect(refs).toEqual([{ key: 'hr', version: 2 }]);
    expect(
      extractReferenceReferences({
        response: { data: { details: { agents: [] } }, status: 422 },
      }),
    ).toBeNull();
    expect(
      extractReferenceReferences({
        response: {
          data: { details: { agents: [{ key: 'hr', version: 1 }] } },
        },
      }),
    ).toBeNull();
  });
});

describe('modelsCountByProvider', () => {
  it('按供应商统计模型数量，含停用', () => {
    expect(
      modelsCountByProvider(
        [
          model(),
          model({ id: 'm-2', status: 0 }),
          model({ id: 'm-3', providerId: 'p-2' }),
        ],
        'p-1',
      ),
    ).toBe(2);
  });
});
