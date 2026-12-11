import { STATISTICS_SYSTEM_PROMPT } from './prompt';
import { STATISTICS_ROUTING_KEYWORDS, STATISTICS_TOOL_KEYS } from './tools';

/**
 * 业务 Agent 的配置记录。
 *
 * 它是 `sys_agent_definition` 的种子来源，不是 Nest 模块；
 * runtime 只按 key 读配置，不认识「统计」这个业务名。
 */
export const STATISTICS_AGENT = {
  /** 全局唯一 key */
  key: 'statistics',
  /** 展示名 */
  name: '业务助手',
  /** 给路由模型看的描述 */
  description:
    '回答系统内的统计问题（用户数、登录次数、登录失败、操作次数），以及知识库资料问答（制度、规范、简历、合同、报告等），支持时间范围与部门维度。',
  /** 系统提示词 */
  systemPrompt: STATISTICS_SYSTEM_PROMPT,
  /** 主模型 */
  model: 'standard-chat',
  /** 兜底模型；当前模型库只保留主模型，不再配置兜底 */
  fallbackModel: null,

  /** 工具白名单 */
  tools: [...STATISTICS_TOOL_KEYS],
  /** 路由关键词 */
  routingKeywords: STATISTICS_ROUTING_KEYWORDS,
  /** 可见范围 */
  permissionScope: 'all',
  /** 步数上限 */
  maxSteps: 5,
  /** 单次超时 */
  timeoutMs: 90_000,
  /** 上下文预算 */
  tokenBudget: 8000,
  /** 版本 */
  version: 1,
} as const;
