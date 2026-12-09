import type { ModelMessage } from 'ai';

import { estimateTokens } from './token-estimate';

/** 一轮对话的纯文本形态，工具结果在进入上下文前已被剥掉 */
export interface ContextTurn {
  /** 角色 */
  role: 'assistant' | 'user';
  /** 纯文本 */
  text: string;
}

/** 组装入参 */
export interface ContextInput {
  /** Agent 的 system prompt */
  systemPrompt: string;
  /** 工具目录（名称 + 说明），逐字节稳定 */
  toolCatalog: string;
  /** 指标目录摘要 */
  metricCatalog: string;
  /** 用户已知信息（长期记忆），最多 10 条 */
  memories: { key: string; value: unknown }[];
  /** 滚动摘要 */
  summary: null | string;
  /** 已确认槽位 */
  facts: Record<string, unknown>;
  /** 上一轮结论 */
  lastConclusion?: string;
  /** 最近对话，按时间正序，最后一条是当前问题 */
  history: ContextTurn[];
  /** 单次预算（token） */
  tokenBudget: number;
  /** 当前日期，未传则按服务端时区生成 */
  currentDate?: string;
}

/** 裁剪情况，写进 trace 便于复盘 */
export interface ContextTrim {
  /** 丢掉的历史轮数 */
  droppedTurns: number;
  /** 摘要是否被截断 */
  summaryTruncated: boolean;
  /** 事实层是否被压缩 */
  factsTrimmed: boolean;
}

/** 组装结果 */
export interface BuiltContext {
  /** system 文本 */
  system: string;
  /** 发给模型的消息 */
  messages: ModelMessage[];
  /** 估算 token */
  estimatedTokens: number;
  /** 裁剪情况 */
  trim: ContextTrim;
}

/**
 * 按 8k 预算组装上下文。
 *
 * 分配（按定义表 `tokenBudget` 等比例缩放）：
 * 静态层 31.25%、摘要 10%、最近 3 轮 15%，其余留给工具句柄与输出。
 * 超预算时先砍最老的一轮，再截摘要，最后压缩事实层。
 */
export function buildContext(input: ContextInput): BuiltContext {
  const budget = Math.max(2000, input.tokenBudget);
  const staticBudget = Math.floor(budget * 0.3125);
  const summaryBudget = Math.floor(budget * 0.1);
  const recentBudget = Math.floor(budget * 0.15);

  const factsText =
    Object.keys(input.facts).length > 0 ? JSON.stringify(input.facts) : '无';
  const memoryText =
    input.memories.length > 0
      ? input.memories
          .map((item) => `- ${item.key}: ${JSON.stringify(item.value)}`)
          .join('\n')
      : '无';

  const currentDate =
    input.currentDate ??
    new Intl.DateTimeFormat('zh-CN', {
      dateStyle: 'full',
      timeZone: 'Asia/Shanghai',
    }).format(new Date());

  const staticSections = [
    input.systemPrompt,
    `## 当前日期\n${currentDate}\n“本月/上月/今天/最近”等相对时间以此为准。`,
    `## 可用工具\n${input.toolCatalog || '无'}`,
    `## 指标目录\n${input.metricCatalog || '无'}`,
    `## 用户已知信息\n${memoryText}`,
  ];
  let staticText = staticSections.join('\n\n');
  if (estimateTokens(staticText) > staticBudget) {
    staticText = truncateToTokens(staticText, staticBudget);
  }

  let summary = input.summary ?? '';
  let summaryTruncated = false;
  if (summary && estimateTokens(summary) > summaryBudget) {
    summary = truncateToTokens(summary, summaryBudget);
    summaryTruncated = true;
  }

  const trimmedFacts = { ...input.facts };
  let factsTrimmed = false;
  if (estimateTokens(factsText) > staticBudget / 3) {
    factsTrimmed = true;
    delete trimmedFacts.filters;
  }

  const factSection = [
    '## 已确认槽位',
    Object.keys(trimmedFacts).length > 0 ? JSON.stringify(trimmedFacts) : '无',
    input.lastConclusion ? `## 上一轮结论\n${input.lastConclusion}` : '',
    summary ? `## 会话摘要\n${summary}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const system = `${staticText}\n\n${factSection}`;

  const messages: ModelMessage[] = [];
  let used = 0;
  let droppedTurns = 0;
  for (let index = input.history.length - 1; index >= 0; index -= 1) {
    const turn = input.history[index];
    if (!turn) continue;
    const cost = estimateTokens(turn.text);
    if (used + cost > recentBudget && messages.length > 0) {
      droppedTurns = index + 1;
      break;
    }
    messages.unshift({ content: turn.text, role: turn.role });
    used += cost;
  }

  const estimatedTokens =
    estimateTokens(system) + used + Math.floor(budget * 0.125);

  return {
    estimatedTokens,
    messages,
    system,
    trim: { droppedTurns, factsTrimmed, summaryTruncated },
  };
}

/**
 * 按 token 估算截断文本，保留前 N 个 token 对应的字符。
 *
 * @param text 原文
 * @param maxTokens 上限
 */
function truncateToTokens(text: string, maxTokens: number): string {
  if (estimateTokens(text) <= maxTokens) return text;
  // 中文 1 字 1 token、英文 4 字符 1 token，按 2 字符 ≈ 1 token 保守截断
  const maxChars = Math.max(0, maxTokens * 2);
  return `${text.slice(0, maxChars)}…`;
}
