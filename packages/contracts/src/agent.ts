/**
 * Agent 契约。
 *
 * 这里只放前后端共用的类型：UI 消息流里的 data part、artifact、
 * 配置与运行记录的列表 DTO。工具入参的 Zod schema 留在后端，
 * 前端不复制一份，避免两处定义漂移。
 */

/** Agent 发布状态 */
export type AgentStatus = 'draft' | 'published';

/** 工具类型：只读、写入、交互（反问） */
export type AgentToolKind = 'interactive' | 'read' | 'write';

/** 工具风险等级 */
export type AgentToolRisk = 'high' | 'low' | 'medium';

/** 运行状态 */
export type AgentRunStatus = 'failed' | 'running' | 'stopped' | 'succeeded';

/** 链路节点类型，与文档第 10 章的 span 命名一致 */
export type AgentSpanType = 'agent' | 'llm' | 'route' | 'tool';

/** 图表类型，前端据此映射 ECharts，不接受模型直接产出 option */
export type AgentChartMarkType = 'bar' | 'line' | 'pie';

/** 图表序列 */
export interface AgentChartSeries {
  /** 序列名，通常是指标名 */
  name: string;
  /** 与维度对齐的数值 */
  data: number[];
}

/** 极简图表描述 */
export interface AgentChartSpec {
  /** 图形类型 */
  markType: AgentChartMarkType;
  /** 维度字段名，例如 dept */
  dimension: string;
  /** 维度取值，例如各部门名称 */
  categories: string[];
  /** 度量字段名，例如 gmv */
  measures: string[];
  /** 序列数据 */
  series: AgentChartSeries[];
}

/** 表格 artifact 的摘要，超过 100 行时只传 artifactId 与行数 */
export interface AgentTableArtifact {
  /** artifact ID，用于分页拉全量 */
  artifactId: string;
  /** 列名 */
  columns: string[];
  /** 总行数 */
  rowCount: number;
  /** 前 5 行预览 */
  preview: Record<string, unknown>[];
}

/** 引用 artifact，P2 知识库使用，P1 只定义结构 */
export interface AgentCitationArtifact {
  /** 切片 ID */
  chunkId: string;
  /** 文档 ID */
  documentId?: string;
  /** 文档标题 */
  docTitle: string;
  /** 章节路径 */
  headingPath?: null | string;
  /** 原文偏移；当前按切片序号占位，P2.4 渲染时按 chunk 打开 */
  offset: number;
  /** 页码起点 */
  pageFrom?: null | number;
  /** 页码终点 */
  pageTo?: null | number;
  /** 命中分数，仅用于调试与排序 */
  score?: number;
  /** 片段摘要 */
  snippet?: string;
}

/** 文件 artifact */
export interface AgentFileArtifact {
  /** 文件名 */
  name: string;
  /** 下载地址 */
  url: string;
  /** 字节数 */
  size: number;
}

/** 统一 artifact，每个 Agent 不再自定义输出格式 */
export type AgentArtifact =
  | (AgentChartSpec & { type: 'chart' })
  | (AgentCitationArtifact & { type: 'citation' })
  | (AgentFileArtifact & { type: 'file' })
  | (AgentTableArtifact & { type: 'table' });

/** 阶段提示，替代干等 */
export interface AgentStageData {
  /** 阶段标识 */
  stage: 'context' | 'degrade' | 'route' | 'summarize' | 'tool';
  /** 展示文案，例如「正在查询数据」 */
  label: string;
  /** 当前工具 key，非工具阶段为空 */
  toolKey?: string;
}

/** 对外错误语义，只有这两种（外加权限拒绝） */
export type AgentErrorCode = 'NO_DATA' | 'PERMISSION_DENIED' | 'UNAVAILABLE';

/** 错误 data part */
export interface AgentErrorData {
  /** 稳定错误码 */
  code: AgentErrorCode;
  /** 可读文案，不含原始错误 */
  message: string;
}

/** 消息流里使用的自定义 data part */
// 用 type 而不是 interface：AI SDK 的 UIDataTypes 是 Record<string, unknown>，
// 只有类型别名才具备隐式索引签名兼容。
export type AgentDataParts = {
  /** 阶段提示 */
  stage: AgentStageData;
  /** 渲染用 artifact */
  artifact: AgentArtifact;
  /** 可读错误 */
  error: AgentErrorData;
};

/** 消息元信息，随 start/finish chunk 下发 */
export interface AgentMessageMetadata {
  /** 会话 ID */
  sessionId: string;
  /** 链路 ID，与 run.id 一致 */
  traceId: string;
  /** 命中的 Agent key */
  agentKey?: string;
  /** 命中的 Agent 版本 */
  agentVersion?: number;
  /** 是否降级 */
  degraded?: boolean;
  /** 用量与成本，仅 finish 有值 */
  usage?: {
    cachedInputTokens?: number;
    inputTokens: number;
    outputTokens: number;
    cost: number;
  };
}

/** Agent 定义（列表/详情） */
export interface AgentDefinition {
  /** 主键 */
  id: string;
  /** 全局唯一 key */
  key: string;
  /** 展示名 */
  name: string;
  /** 给路由模型看的描述 */
  description: string;
  /** 只写角色、边界、输出约束 */
  systemPrompt: string;
  /** 主模型 key */
  model: string;
  /** 兜底模型 key */
  fallbackModel: null | string;
  /** 工具白名单 */
  tools: string[];
  /** 路由关键词，规则路由用 */
  routingKeywords: string[];
  /** 可见范围：all / role:xxx / dept:xxx */
  permissionScope: string;
  /** 步数上限 */
  maxSteps: number;
  /** 单次超时（毫秒） */
  timeoutMs: number;
  /** 上下文预算（token） */
  tokenBudget: number;
  /** 版本号 */
  version: number;
  /** 草稿 / 发布 */
  status: AgentStatus;
  /** 创建时间 */
  createTime: string;
  /** 更新时间 */
  updateTime: string;
}

/** 删除 Agent 同一 key 全部版本的结果 */
export interface AgentDefinitionDeleteResult {
  /** 删除的版本数 */
  deleted: number;
  /** Agent key */
  key: string;
}

/** 模型被引用的逐版本明细 */
export interface AgentModelReference {
  /** 定义主键 */
  id: string;
  /** Agent key */
  key: string;
  /** Agent 名称 */
  name: string;
  /** 版本号 */
  version: number;
  /** 草稿 / 已发布 */
  status: AgentStatus;
  /** 主模型 key */
  model: null | string;
  /** 兜底模型 key */
  fallbackModel: null | string;
}

/** 工具注册表条目 */
export interface AgentToolItem {
  /** 主键 */
  id: string;
  /** 工具 key，snake_case 动词开头 */
  key: string;
  /** 展示名 */
  name: string;
  /** 工具说明，写清什么时候用、什么时候不要用 */
  description: string;
  /** 只读 / 写入 / 交互 */
  kind: AgentToolKind;
  /** 需要的额外权限码，只读工具为空 */
  permissionCode: null | string;
  /** 是否启用 */
  enabled: boolean;
  /** 入参 schema（只读展示） */
  inputSchema: Record<string, unknown>;
  /** 出参 schema（只读展示） */
  outputSchema: Record<string, unknown>;
  /** 引用该工具的 Agent 定义总数（草稿 + 已发布） */
  referenceCount: number;
  /** 其中已发布的 Agent 数；停用会影响这些线上 Agent */
  publishedReferenceCount: number;
  /** 当前配置版本 */
  version: number;
  /** 配置负责人 */
  owner: null | string;
  /** 风险等级 */
  riskLevel: AgentToolRisk;
  /** 是否已弃用 */
  deprecated: boolean;
  /** 最近修改人名称 */
  updatedByName: null | string;
  /** 最近修改时间 */
  updatedAt: string;
  /** 历史版本数 */
  revisionCount: number;
}

/** 工具配置的历史版本 */
export interface AgentToolRevision {
  /** 主键 */
  id: string;
  /** 版本号 */
  version: number;
  /** seed / update / rollback */
  action: string;
  /** 变更说明 */
  changeNote: null | string;
  /** 回滚来源版本 */
  sourceVersion: null | number;
  /** 操作人 */
  operatorName: null | string;
  /** 创建时间 */
  createdAt: string;
  /** 当时的配置快照；列表接口不返回完整快照 */
  snapshot?: Record<string, unknown>;
}

/** 工具近 N 天运行概况，由 tool span 聚合而来 */
export interface AgentToolUsage {
  /** 工具 key */
  key: string;
  /** 调用次数 */
  calls: number;
  /** 成功次数 */
  succeeded: number;
  /** 失败次数 */
  failed: number;
  /** P95 耗时（毫秒）；窗口内没有完结调用时为 null */
  p95Ms: null | number;
  /** 最近一次调用时间（ISO）；从未调用为 null */
  lastCalledAt: null | string;
}

/** 工具运行概况列表 */
export interface AgentToolUsageResult {
  /** 统计窗口天数 */
  windowDays: number;
  /** 按调用次数倒序 */
  items: AgentToolUsage[];
}

/** 模型供应商（密钥只返回掩码） */
export interface AgentModelProvider {
  /** 主键 */
  id: string;
  /** 供应商编码 */
  code: string;
  /** 展示名 */
  name: string;
  /** 兼容 OpenAI 协议的地址 */
  baseUrl: string;
  /** 密钥掩码，例如 sk-****abcd */
  apiKeyMask: string;
  /** 单次超时（毫秒） */
  timeoutMs: number;
  /** 最大重试次数 */
  maxRetries: number;
  /** 是否启用 */
  enabled: boolean;
}

/** 模型 */
export interface AgentModel {
  /** 主键 */
  id: string;
  /** 模型 key，定义表引用这一列 */
  key: string;
  /** 供应商 ID */
  providerId: string;
  /** 供应商编码，列表回填 */
  providerCode: string;
  /** 供应商原始模型名 */
  modelId: string;
  /** 上下文窗口 */
  contextWindow: number;
  /** 最大输出 */
  maxOutput: number;
  /** 输入单价（每 1M token） */
  priceIn: number;
  /** 输出单价（每 1M token） */
  priceOut: number;
  /** 缓存命中输入单价（每 1M token） */
  priceCachedIn: number;
  /** 能力标记，如 toolCall / vision */
  capabilities: Record<string, boolean>;
  /** 状态：1 启用、0 停用 */
  status: number;
}

/** 指标目录条目 */
/** 指标聚合方式；custom 表示直接写表达式 */
export type MetricAggregation =
  | 'avg'
  | 'count'
  | 'count_distinct'
  | 'custom'
  | 'max'
  | 'min'
  | 'sum';

/** 结构化过滤操作符 */
export type MetricFilterOp =
  | 'eq'
  | 'gt'
  | 'gte'
  | 'in'
  | 'is_null'
  | 'lt'
  | 'lte'
  | 'neq'
  | 'not_null';

/** 指标过滤条件：只作用于取数表自身列 */
export interface MetricFilter {
  /** 列名 */
  column: string;
  /** 操作符 */
  op: MetricFilterOp;
  /** 比较值；in 为数组，null 判断可省略 */
  value?: unknown;
}

/** 指标时间粒度：不聚合时间、按日、按周（周一开始）、按月 */
export type MetricGrain = 'day' | 'month' | 'week';

/** 指标周期对比方式 */
export type MetricComparison = 'none' | 'previous_period' | 'previous_year';

/** 周期对比结果；小样本时只返回 suppressed，不返回差值 */
export interface MetricComparisonResult {
  /** 对比窗口标签 */
  label: string;
  /** 对比窗口起始日 */
  from: string;
  /** 对比窗口结束日 */
  to: string;
  /** 对比窗口的数值；被披露策略抑制时为 null */
  previousValue: null | number;
  /** 当前值 - 对比值 */
  delta: null | number;
  /** 环比/同比百分比；对比值为 0 或缺失时为 null */
  deltaPct: null | number;
  /** 对比窗口是否因样本不足被抑制 */
  suppressed: boolean;
}

/** 指标版本动作 */
export type AgentMetricRevisionAction =
  | 'create'
  | 'import'
  | 'rollback'
  | 'seed'
  | 'update';

/** 指标版本快照条目 */
export interface AgentMetricRevision {
  /** 主键 */
  id: string;
  /** 版本号，从 1 开始 */
  version: number;
  /** 本次动作 */
  action: AgentMetricRevisionAction;
  /** 变更说明 */
  changeNote: null | string;
  /** 相对上一版本变化的字段 */
  changedFields: string[];
  /** 相对当前口径会变化的字段，用于回滚前提示 */
  diffFromCurrent: string[];
  /** 回滚来源版本；普通更新为空 */
  sourceVersion: null | number;
  /** 操作人名称 */
  operatorName: null | string;
  /** 创建时间 */
  createdAt: string;
}

/** 指标定义 */
export interface MetricDefinition {
  /** 主键 */
  id: string;
  /** 引用该指标的评测用例数；列表接口计算，编辑接口不返回 */
  evalCaseCount?: number;
  /** 指标 key，如 new_users */
  key: string;
  /** 指标名 */
  name: string;
  /** 同义词，用于检索与选指标 */
  synonyms: string[];
  /** 聚合表达式，结构化口径由服务端编译，custom 时人工填写 */
  expression: string;
  /** 聚合方式 */
  aggregation: MetricAggregation;
  /** 度量列；count 允许 * */
  measure: null | string;
  /** 结构化过滤条件 */
  filters: MetricFilter[];
  /** 取数表 */
  sourceTable: string;
  /** 可用维度 */
  dimensions: string[];
  /** 时间字段 */
  timeField: string;
  /** 单位，如 人 / 次 / 元 */
  unit: string;
  /** 状态：1 启用、0 停用 */
  status: number;
  /** 当前版本号 */
  version?: number;
  /** 最后更新时间 */
  updatedAt?: string;
  /** 最后操作人名称 */
  updatedByName?: null | string;
}

/** 会话 */
export interface AgentSession {
  /** 会话 ID */
  id: string;
  /** 标题，首轮问题截断 */
  title: string;
  /** 命中的 Agent key */
  agentKey: string;
  /** 命中的 Agent 名称，列表回填 */
  agentName?: string;
  /** 命中的 Agent 版本 */
  agentVersion: number;
  /** 最近活跃时间 */
  lastActiveAt: string;
  /** 创建时间 */
  createTime: string;
}

/** 消息（parts 原样回放） */
export interface AgentMessage {
  /** 消息 ID */
  id: string;
  /** 角色 */
  role: 'assistant' | 'system' | 'user';
  /** 历史消息的 run 元信息；老消息没有 runId 时为空 */
  metadata?: Pick<AgentMessageMetadata, 'sessionId' | 'traceId'>;
  /** AI SDK UIMessage.parts 原样结构 */
  parts: Record<string, unknown>[];
  /** 实际使用的模型 key */
  model: null | string;
  /** 输入 token */
  inputTokens: null | number;
  /** 输出 token */
  outputTokens: null | number;
  /** 创建时间 */
  createTime: string;
}

/** 大结果 artifact */
export interface AgentArtifactRecord {
  /** artifact ID */
  id: string;
  /** 类型 */
  type: AgentArtifact['type'];
  /** 行数 */
  rowCount: null | number;
  /** 小结果直接带 payload，大结果为空 */
  payload: null | Record<string, unknown>;
  /** 过期时间 */
  expiresAt: null | string;
  /** 创建时间 */
  createTime: string;
}

/** 运行记录 */
export interface AgentRun {
  /** run ID，同时是 traceId */
  id: string;
  /** 会话 ID */
  sessionId: string;
  /** Agent key */
  agentKey: string;
  /** Agent 版本 */
  agentVersion: number;
  /** 状态 */
  status: AgentRunStatus;
  /** 是否降级 */
  degraded: boolean;
  /** 端到端耗时 */
  latencyMs: null | number;
  /** 成本（元） */
  cost: number;
  /** 实际使用的模型 key */
  model: null | string;
  /** 输入 token */
  inputTokens: number;
  /** 输出 token */
  outputTokens: number;
  /** 稳定错误码，不对外展示原始错误 */
  errorCode: null | string;
  /** 该 run 下状态为 failed 的 span 数 */
  failedSpanCount: number;
  /** 创建时间 */
  createTime: string;
}

/**
 * 运行记录筛选条件。
 *
 * 时间字段用 ISO 字符串，区间为闭区间；空值表示不限制。
 * 后端与列表、汇总共用同一组条件，保证「汇总口径 = 列表口径」。
 */
export interface AgentRunListQuery {
  /** 按 Agent key 精确筛选 */
  agentKey?: string;
  /** 按状态筛选 */
  status?: AgentRunStatus;
  /** 开始时间（含） */
  startTime?: string;
  /** 结束时间（含） */
  endTime?: string;
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
  /** 只看含失败 span 的运行记录 */
  failedSpanOnly?: boolean;
}

/** 运行记录汇总，按当前筛选条件聚合 */
export interface AgentRunSummary {
  /** 记录总数 */
  total: number;
  /** 成功数 */
  succeeded: number;
  /** 失败数 */
  failed: number;
  /** 已停止数 */
  stopped: number;
  /** 进行中数 */
  running: number;
  /** 成功率（0-1），没有已结束记录时为空 */
  successRate: null | number;
  /** 平均耗时（毫秒），只统计有耗时的记录 */
  avgLatencyMs: null | number;
  /** 总成本（元） */
  totalCost: number;
  /** 输入 token 合计 */
  inputTokens: number;
  /** 输出 token 合计 */
  outputTokens: number;
}

/** 反馈评分 */
export type AgentFeedbackRating = 'down' | 'up';

/** 负反馈原因；正向反馈不返回原因 */
export type AgentFeedbackReason =
  | 'bad_citation'
  | 'missing_data'
  | 'other'
  | 'too_slow'
  | 'wrong_answer'
  | 'wrong_tool';

/** 反馈处理状态 */
export type AgentFeedbackStatus = 'dismissed' | 'open' | 'resolved';

/** 一条运行反馈 */
export interface AgentFeedback {
  /** 主键 */
  id: string;
  /** 所属 run，同时是 traceId */
  runId: string;
  /** 所属会话 */
  sessionId: string;
  /** 提交用户 */
  userId: string;
  /** 提交用户姓名快照 */
  userName: null | string;
  /** Agent key */
  agentKey: string;
  /** Agent 版本 */
  agentVersion: number;
  /** 评分 */
  rating: AgentFeedbackRating;
  /** 负反馈原因 */
  reasonCode: AgentFeedbackReason | null;
  /** 用户备注 */
  comment: null | string;
  /** 问题快照 */
  question: string;
  /** 回答快照 */
  answer: null | string;
  /** 处理状态 */
  status: AgentFeedbackStatus;
  /** 处理人 */
  handledByName: null | string;
  /** 处理时间 */
  handledAt: null | string;
  /** 提交时间 */
  createTime: string;
  /** 更新时间 */
  updateTime: string;
}

/** 提交或更新反馈 */
export interface AgentFeedbackSubmitInput {
  /** 所属 run */
  runId: string;
  /** 评分 */
  rating: AgentFeedbackRating;
  /** 负反馈原因，正向反馈可为空 */
  reasonCode?: AgentFeedbackReason;
  /** 备注，最多 2000 字 */
  comment?: string;
}

/** 反馈列表筛选 */
export interface AgentFeedbackListQuery {
  /** 按 Agent key 筛选 */
  agentKey?: string;
  /** 按评分筛选 */
  rating?: AgentFeedbackRating;
  /** 按处理状态筛选 */
  status?: AgentFeedbackStatus;
  /** 开始时间（含） */
  startTime?: string;
  /** 结束时间（含） */
  endTime?: string;
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 反馈原因分布 */
export interface AgentFeedbackReasonCount {
  /** 原因 */
  reasonCode: AgentFeedbackReason;
  /** 数量 */
  count: number;
}

/** 反馈汇总 */
export interface AgentFeedbackSummary {
  /** 总数 */
  total: number;
  /** 正向数 */
  up: number;
  /** 负向数 */
  down: number;
  /** 好评率；没有反馈时为空 */
  upRate: null | number;
  /** 待处理负反馈数 */
  open: number;
  /** 负反馈原因分布，按数量降序 */
  byReason: AgentFeedbackReasonCount[];
}

/** 更新反馈处理状态 */
export interface AgentFeedbackStatusInput {
  /** 目标状态；open 表示重新打开 */
  status: AgentFeedbackStatus;
}

/** 链路节点状态：running 仍在执行，stopped 为被打断 */
export type AgentSpanStatus = 'failed' | 'running' | 'stopped' | 'succeeded';

/** 链路节点 */
export interface AgentSpan {
  /** 主键 */
  id: string;
  /** 上级节点 */
  parentId: null | string;
  /** 节点类型 */
  type: AgentSpanType;
  /** 固定命名：route / agent:key / llm / tool:name */
  name: string;
  /** 开始时间 */
  startedAt: string;
  /** 结束时间 */
  endedAt: null | string;
  /** 用量、模型、降级原因等 */
  payload: Record<string, unknown>;
  /** 节点状态，用于标红失败节点 */
  status: AgentSpanStatus;
  /** 子节点，接口按树返回 */
  children: AgentSpan[];
}

/** 对话请求体 */
export interface AgentChatRequest {
  /** 会话 ID，省略则新建 */
  sessionId?: string;
  /** AI SDK UIMessage 数组，原样回传 */
  messages: Record<string, unknown>[];
  /** 触发方式 */
  trigger?: 'regenerate-message' | 'submit-message';
  /** 重新生成时的消息 ID */
  messageId?: string;
}

/** 停止请求体 */
export interface AgentStopRequest {
  /** 指定要停止的 run，省略则停当前会话的活跃 run */
  runId?: string;
}

/** 停止结果 */
export interface AgentStopResult {
  /** 被停止的 run */
  runId: string;
  /** 是否已停止 */
  stopped: boolean;
}

/** 评测用例（golden set 的库内副本） */
export interface AgentEvalCase {
  /** 主键 */
  id: string;
  /** 所属 Agent key */
  agentKey: string;
  /** 问题 */
  input: string;
  /** 期望命中的指标 key，已去重 */
  expected: string[];
  /** 是否参与评测 */
  enabled: boolean;
  /** 标签 */
  tags: string[];
  /** 创建时间 */
  createTime: string;
}

/** 评测用例写入体 */
export interface AgentEvalCaseInput {
  /** 所属 Agent key，仅新增时传 */
  agentKey?: string;
  /** 问题 */
  input: string;
  /** 期望命中的指标 key，写入前会去重 */
  expected: string[];
  /** 是否参与评测，默认 true */
  enabled?: boolean;
  /** 标签 */
  tags?: string[];
}

/** 单条评测明细 */
export interface AgentEvalCaseResult {
  /** 用例输入 */
  input: string;
  /** 是否通过 */
  passed: boolean;
  /** 实际选中的指标 */
  picked: null | string;
  /** 期望指标 */
  expected: string[];
}

/** 一次评测的报告，与发布门槛共用同一份结构 */
export interface AgentEvalReport {
  /** 是否有可执行的启用用例 */
  applicable: boolean;
  /** 通过率（0-1） */
  accuracy: number;
  /** 通过数 */
  passed: number;
  /** 总数 */
  total: number;
  /** 失败明细，最多 20 条 */
  failures: AgentEvalCaseResult[];
}

/** 工具被引用情况 */
export interface AgentToolReference {
  /** 定义主键 */
  id: string;
  /** Agent key */
  key: string;
  /** Agent 名称 */
  name: string;
  /** 版本号 */
  version: number;
  /** 草稿 / 已发布 */
  status: AgentStatus;
}

/** 工具试运行结果 */
export interface AgentToolTrialResult {
  /** 是否真的执行了工具；false 表示仅做了入参校验或依赖运行时上下文无法执行 */
  executed: boolean;
  /** 耗时（毫秒） */
  durationMs: number;
  /** 工具返回结构，executed 为 false 时为空 */
  result?: unknown;
  /** 稳定错误文案，不含堆栈 */
  error: null | string;
}

/** 重放结果 */
export interface AgentRunReplayResult {
  /** 新会话 ID */
  sessionId: string;
  /** 新 run ID */
  runId: string;
  /** 沿用的 Agent key */
  agentKey: string;
  /** 沿用的 Agent 版本 */
  agentVersion: number;
  /** 被重放的原 run ID */
  replayOfRunId: string;
}

/** 模型连通性测试结果 */
export interface AgentModelTestResult {
  /** 是否连通 */
  ok: boolean;
  /** 请求耗时（毫秒） */
  latencyMs: number;
  /** 供应商返回的模型条数，取不到时为 0 */
  modelCount: number;
  /** 探测方式：models 走 /models 列表，chat 为降级的最小对话探测 */
  mode: 'chat' | 'models';
  /** 稳定错误文案，不含密钥、堆栈与响应体原文 */
  error: null | string;
}

/** 指标试算入参；SQL 由指标定义拼出，这里只给查询条件 */
export interface AgentMetricPreviewInput {
  /** 起始日期，YYYY-MM-DD */
  from: string;
  /** 结束日期，YYYY-MM-DD */
  to: string;
  /** 分组维度，必须属于该指标的 dimensions */
  dimension?: string;
  /** 时间粒度；与 dimension 互斥 */
  grain?: MetricGrain;
  /** 周期对比；仅支持不分组、不拆时间粒度的总量 */
  comparison?: MetricComparison;
  /** IANA 时区，非法或缺省回退 Asia/Shanghai */
  timezone?: string;
}

/** 指标试算结果 */
export interface AgentMetricPreviewResult {
  /** 结果列名，顺序与 SQL 一致 */
  columns: string[];
  /** 披露策略说明；没有分组被隐藏时不返回 */
  note?: string;
  /** 结果行，分组最多 20 行、时间序列最多 90 行；小样本分组已隐藏 */
  rows: Record<string, unknown>[];
  /** 实际返回行数 */
  rowCount: number;
  /** 本次使用的时间粒度 */
  grain?: MetricGrain;
  /** 周期对比；仅总量查询返回 */
  comparison?: MetricComparisonResult;
  /** 因样本不足被隐藏的分组数（含互补抑制） */
  suppressedCount: number;
}

/** 已登记取数表的字段 */
export interface AgentMetricTableColumn {
  /** 字段名 */
  name: string;
  /** 数据库类型，如 uuid / timestamp with time zone */
  dataType: string;
  /** 是否允许为空 */
  nullable: boolean;
}

/** 已登记取数表：只展示白名单表，新增表仍需代码评审 */
export interface AgentMetricTable {
  /** 物理表名 */
  table: string;
  /** 业务名称 */
  label: string;
  /** 范围策略：owned 直连归属列，joined 关联 sys_user 判定 */
  scope: 'joined' | 'owned';
  /** 小样本披露阈值 */
  minCellSize: number;
  /** 可用逻辑维度 */
  dimensions: string[];
  /** 字段元数据 */
  columns: AgentMetricTableColumn[];
  /** 引用该表的指标总数 */
  metricCount: number;
  /** 其中启用中的指标数 */
  enabledMetricCount: number;
}

/** 指标近 7 天取数次数 */
export interface AgentMetricUsageItem {
  /** 指标 key */
  key: string;
  /** 取数次数 */
  count: number;
}

/** 指标运行概况 */
export interface AgentMetricUsageResult {
  /** 统计起点 */
  since: string;
  /** 有调用记录的指标 */
  items: AgentMetricUsageItem[];
}

/** 指标 YAML 导出结果 */
export interface AgentMetricYamlExport {
  /** 文件名 */
  filename: string;
  /** YAML 文本 */
  content: string;
  /** 指标条数 */
  count: number;
}

/** 指标 YAML 导入的一条问题 */
export interface AgentMetricImportIssue {
  /** 指标 key；结构错误时可能为空 */
  key: string;
  /** 字段名 */
  field?: string;
  /** 问题说明 */
  message: string;
}

/** 指标 YAML 导入结果 */
export interface AgentMetricImportResult {
  /** 是否只校验未写入 */
  dryRun: boolean;
  /** 文件内指标总数 */
  total: number;
  /** 新建数量 */
  created: number;
  /** 更新数量 */
  updated: number;
  /** 跳过数量 */
  skipped: number;
  /** 逐项问题 */
  issues: AgentMetricImportIssue[];
}

/** 调用看板单日数据 */
export interface AgentMetricUsageDailyPoint {
  /** 日期，YYYY-MM-DD（Asia/Shanghai） */
  date: string;
  /** 取数次数 */
  count: number;
}

/** 调用看板 Top 指标 */
export interface AgentMetricUsageTopItem {
  /** 指标 key */
  key: string;
  /** 指标名 */
  name: string;
  /** 取数次数 */
  count: number;
  /** 占窗口总调用量比例，0-1 */
  share: number;
}

/** 指标调用看板 */
export interface AgentMetricUsageDashboard {
  /** 统计天数 */
  days: number;
  /** 统计起点 */
  since: string;
  /** 统计终点 */
  until: string;
  /** 窗口内总取数次数 */
  totalQueries: number;
  /** 有调用的指标数 */
  activeMetrics: number;
  /** 启用指标总数 */
  enabledMetrics: number;
  /** 启用但零调用的指标数 */
  zeroUsageMetrics: number;
  /** 每日总量 */
  daily: AgentMetricUsageDailyPoint[];
  /** Top 指标 */
  top: AgentMetricUsageTopItem[];
  /** 启用但零调用的指标 */
  zeroUsage: AgentMetricUsageTopItem[];
}

/** 指标接入后自动生成的评测用例 */
export interface AgentMetricEvalCaseDraft {
  /** 问题 */
  input: string;
  /** 期望命中的指标 key */
  expected: string[];
  /** 标签 */
  tags: string[];
}

/** 自动生成评测用例的结果 */
export interface AgentMetricEvalCaseGenerateResult {
  /** 新建数量 */
  created: number;
  /** 已存在而跳过的数量 */
  skipped: number;
  /** 新建的用例 */
  items: AgentEvalCase[];
}
