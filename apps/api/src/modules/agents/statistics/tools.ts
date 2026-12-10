/**
 * 统计 Agent 的工具白名单。
 *
 * 与 `sys_agent_tool.key` 对齐；runtime 只会把这里列出的工具交给模型，
 * 工具本身的行为在 `modules/agent-tools` 里，配置改不了实现。
 */
export const STATISTICS_TOOL_KEYS = [
  'search_metrics',
  'describe_metric',
  'query_metric',
  'render_chart',
  'clarify',
  'search_knowledge',
] as const;

/** 工具 key 类型 */
export type StatisticsToolKey = (typeof STATISTICS_TOOL_KEYS)[number];

/** 路由关键词：规则路由用，命中越多越优先 */
export const STATISTICS_ROUTING_KEYWORDS = [
  '统计',
  '多少',
  '数量',
  '人数',
  '次数',
  '新增',
  '登录',
  '操作',
  '趋势',
  '占比',
  '排名',
  '环比',
  '同比',
  '用户数',
  '失败',
  '知识库',
  '文档',
  '制度',
  '流程',
  '政策',
  '资料',
];
