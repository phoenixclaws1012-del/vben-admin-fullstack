import type { AgentApi } from '#/api/agent';

/**
 * 模型配置页的纯逻辑：格式化、能力标记、引用明细解析、错误文案。
 *
 * 跨页数据编排（统计引用方、拉模型列表）在 `modules/impact.ts`，
 * 这里不 import 请求层，保证可以直接单测。
 */

/**
 * 上下文窗口 / 最大输出格式化：1024 进制，保留两位。
 *
 * @param tokens token 数
 */
export function formatTokenCount(tokens: number = 0): string {
  const value = tokens;
  if (value >= 1024 * 1024) {
    return `${round2(value / (1024 * 1024))}M`;
  }
  return `${round2(value / 1024)}K`;
}

/** 保留两位小数并去掉无意义的尾零 */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 单价格式化：空值与非法值显示破折号。
 *
 * @param value 单价（每 1M token）
 */
export function formatPrice(value: null | number | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return value.toFixed(2);
}

/**
 * 取启用中的能力标记，用于能力列。
 *
 * @param row 模型
 */
export function capabilityKeys(row: AgentApi.Model): string[] {
  return Object.entries(row.capabilities ?? {})
    .filter(([, enabled]) => enabled)
    .map(([key]) => key);
}

/**
 * 从 422 响应体提取引用该模型的逐版本明细；非 422 或清单为空时返回 null。
 *
 * @param error 任意异常
 */
export function extractReferenceReferences(
  error: unknown,
): AgentApi.ModelReference[] | null {
  const response = (
    error as {
      response?: {
        data?: { details?: { agents?: unknown } };
        status?: number;
      };
    }
  )?.response;
  if (response?.status !== 422) return null;
  const agents = response.data?.details?.agents;
  if (!Array.isArray(agents) || agents.length === 0) return null;
  return agents.filter((item): item is AgentApi.ModelReference => {
    if (!item || typeof item !== 'object') return false;
    const record = item as Record<string, unknown>;
    return 'key' in record && 'version' in record;
  });
}

/**
 * 从错误里取可读线索；取不到时退化为通用文案，不向外抛原始异常。
 *
 * @param error 任意异常
 */
export function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * 统计指定供应商下挂的模型数量（含停用模型）。
 *
 * @param models 模型列表
 * @param providerId 供应商 ID
 */
export function modelsCountByProvider(
  models: AgentApi.Model[],
  providerId: string,
): number {
  return models.filter((item) => item.providerId === providerId).length;
}
