/**
 * 审计动作与资源类型枚举。
 *
 * 动作命名 `agent.<resource>.<verb>`，埋点服务与单测统一引用这里的常量，
 * 避免字面量散落漂移。
 */
export const AUDIT_ACTION = {
  /** 新增草稿定义 */
  DefinitionCreate: 'agent.definition.create',
  /** 更新定义（派生草稿） */
  DefinitionUpdate: 'agent.definition.update',
  /** 发布版本 */
  DefinitionPublish: 'agent.definition.publish',
  /** 下线版本 */
  DefinitionUnpublish: 'agent.definition.unpublish',
  /** 删除单版本 */
  DefinitionDeleteVersion: 'agent.definition.delete_version',
  /** 删除同 key 全部版本 */
  DefinitionDeleteAllVersions: 'agent.definition.delete_all_versions',

  /** 新增评测用例 */
  EvalCaseCreate: 'agent.eval_case.create',
  /** 更新评测用例 */
  EvalCaseUpdate: 'agent.eval_case.update',
  /** 删除评测用例 */
  EvalCaseDelete: 'agent.eval_case.delete',

  /** 更新工具 */
  ToolUpdate: 'agent.tool.update',
  /** 回滚工具配置版本 */
  ToolRollback: 'agent.tool.rollback',

  /** 新增模型 */
  ModelCreate: 'agent.model.create',
  /** 更新模型 */
  ModelUpdate: 'agent.model.update',
  /** 删除模型 */
  ModelDelete: 'agent.model.delete',
  /** 模型连通性测试 */
  ModelTest: 'agent.model.test',

  /** 新增供应商 */
  ProviderCreate: 'agent.provider.create',
  /** 更新供应商 */
  ProviderUpdate: 'agent.provider.update',

  /** 新增指标 */
  MetricCreate: 'agent.metric.create',
  /** 更新指标 */
  MetricUpdate: 'agent.metric.update',
  /** 删除指标 */
  MetricDelete: 'agent.metric.delete',
  /** 指标试算 */
  MetricTest: 'agent.metric.test',
  /** YAML 导入指标 */
  MetricImport: 'agent.metric.import',
  /** 回滚指标版本 */
  MetricRollback: 'agent.metric.rollback',
  /** 对话内指标取数：每次读取受数据范围约束的分析结果都留痕 */
  MetricQuery: 'agent.metric.query',

  /** 上传知识库文档 */
  KnowledgeUpload: 'agent.knowledge.upload',
  /** 重建知识库索引 */
  KnowledgeReindex: 'agent.knowledge.reindex',
  /** 删除知识库文档 */
  KnowledgeDelete: 'agent.knowledge.delete',
} as const;

/** 审计资源类型 */
export const AUDIT_RESOURCE = {
  Definition: 'definition',
  EvalCase: 'eval_case',
  Tool: 'tool',
  Model: 'model',
  Provider: 'provider',
  Metric: 'metric',
  Knowledge: 'knowledge',
} as const;
