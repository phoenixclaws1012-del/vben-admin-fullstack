import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/**
 * 变更记录的表格与筛选项配置。
 *
 * 动作文案与后端 action 常量一一对应；新增审计动作时在此补一行即可。
 */

/** 资源类型筛选项 */
export const resourceOptions = [
  { label: '定义', value: 'definition' },
  { label: '评测用例', value: 'eval_case' },
  { label: '工具', value: 'tool' },
  { label: '模型', value: 'model' },
  { label: '供应商', value: 'provider' },
  { label: '指标', value: 'metric' },
  { label: '知识库', value: 'knowledge' },
];

/** 动作筛选项 */
export const actionOptions = [
  { label: '创建定义', value: 'agent.definition.create' },
  { label: '更新定义', value: 'agent.definition.update' },
  { label: '发布定义', value: 'agent.definition.publish' },
  { label: '下线定义', value: 'agent.definition.unpublish' },
  { label: '删除版本', value: 'agent.definition.delete_version' },
  { label: '删除全部版本', value: 'agent.definition.delete_all_versions' },
  { label: '创建用例', value: 'agent.eval_case.create' },
  { label: '更新用例', value: 'agent.eval_case.update' },
  { label: '删除用例', value: 'agent.eval_case.delete' },
  { label: '更新工具', value: 'agent.tool.update' },
  { label: '创建模型', value: 'agent.model.create' },
  { label: '更新模型', value: 'agent.model.update' },
  { label: '删除模型', value: 'agent.model.delete' },
  { label: '测试模型', value: 'agent.model.test' },
  { label: '创建供应商', value: 'agent.provider.create' },
  { label: '更新供应商', value: 'agent.provider.update' },
  { label: '创建指标', value: 'agent.metric.create' },
  { label: '更新指标', value: 'agent.metric.update' },
  { label: '删除指标', value: 'agent.metric.delete' },
  { label: '试算指标', value: 'agent.metric.test' },
  { label: '上传文档', value: 'agent.knowledge.upload' },
  { label: '重建索引', value: 'agent.knowledge.reindex' },
  { label: '删除文档', value: 'agent.knowledge.delete' },
];

/** 列表列：首列为展开快照 */
export function useAuditColumns(): VxeTableGridColumns {
  return [
    {
      type: 'expand',
      width: 48,
      // 展开行内容走 content 插槽；写到 default 会塞进单元格被裁成一条
      slots: { content: 'expand' },
    },
    {
      field: 'createdAt',
      slots: { default: 'createdAt' },
      title: '时间',
      width: 170,
    },
    {
      field: 'actorName',
      slots: { default: 'actor' },
      title: '操作人',
      minWidth: 120,
    },
    {
      field: 'action',
      slots: { default: 'action' },
      title: '动作',
      minWidth: 150,
    },
    {
      field: 'resourceType',
      slots: { default: 'resourceType' },
      title: '资源',
      width: 110,
    },
    {
      field: 'resourceKey',
      slots: { default: 'resourceKey' },
      title: 'Key',
      minWidth: 160,
    },
    {
      field: 'summary',
      slots: { default: 'summary' },
      title: '变更摘要',
      minWidth: 220,
    },
  ];
}
