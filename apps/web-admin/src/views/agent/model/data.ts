import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/** 能力标记的中文标签 */
export const capabilityLabels: Record<string, string> = {
  embedding: '向量',
  reasoning: '推理',
  streaming: '流式',
  structuredOutput: '结构化',
  toolCall: '工具',
  vision: '视觉',
};

/** 列表列 */
export function useModelColumns(): VxeTableGridColumns {
  return [
    { field: 'key', minWidth: 150, title: '模型 Key' },
    { field: 'providerCode', minWidth: 110, title: '供应商' },
    { field: 'modelId', minWidth: 130, title: '供应商模型名' },
    {
      field: 'contextWindow',
      slots: { default: 'contextWindow' },
      title: '上下文窗口',
      width: 100,
    },
    {
      field: 'maxOutput',
      slots: { default: 'maxOutput' },
      title: '最大输出',
      width: 100,
    },
    {
      field: 'priceIn',
      slots: { default: 'priceIn' },
      title: '输入单价',
      width: 100,
    },
    {
      field: 'priceCachedIn',
      slots: { default: 'priceCachedIn' },
      title: '缓存单价',
      width: 100,
    },
    {
      field: 'priceOut',
      slots: { default: 'priceOut' },
      title: '输出单价',
      width: 100,
    },
    {
      field: 'capabilities',
      slots: { default: 'capabilities' },
      title: '能力',
      width: 160,
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: '状态',
      width: 110,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 230,
    },
  ];
}

/** 导出列：与表格字段顺序一致，不含操作列 */
export const modelExportColumns = [
  { key: 'key', title: '模型 Key' },
  { key: 'providerCode', title: '供应商' },
  { key: 'modelId', title: '供应商模型名' },
  { key: 'contextWindow', title: '上下文窗口' },
  { key: 'maxOutput', title: '最大输出' },
  { key: 'priceIn', title: '输入单价' },
  { key: 'priceCachedIn', title: '缓存单价' },
  { key: 'priceOut', title: '输出单价' },
  { key: 'capabilities', title: '能力' },
  { key: 'status', title: '状态' },
];
