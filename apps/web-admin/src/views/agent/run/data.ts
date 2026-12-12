import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/** 运行状态筛选项 */
export const statusOptions = [
  { label: '成功', value: 'succeeded' },
  { label: '失败', value: 'failed' },
  { label: '已停止', value: 'stopped' },
  { label: '进行中', value: 'running' },
];

/** 列表列 */
export function useRunColumns(): VxeTableGridColumns {
  return [
    { field: 'id', minWidth: 280, title: 'traceId' },
    { field: 'agentKey', minWidth: 120, title: 'Agent' },
    { field: 'agentVersion', title: '版本', width: 70 },
    { field: 'status', slots: { default: 'status' }, title: '状态', width: 90 },
    {
      field: 'degraded',
      slots: { default: 'degraded' },
      title: '降级',
      width: 80,
    },
    {
      field: 'failedSpanCount',
      slots: { default: 'failedSpan' },
      title: '失败节点',
      width: 90,
    },
    { field: 'sessionId', minWidth: 200, title: '会话 ID' },
    { field: 'errorCode', minWidth: 110, title: '错误码' },
    { field: 'model', minWidth: 130, title: '模型' },
    { field: 'latencyMs', title: '耗时(ms)', width: 100 },
    { field: 'inputTokens', title: '输入', width: 90 },
    { field: 'outputTokens', title: '输出', width: 90 },
    { field: 'cost', title: '成本(元)', width: 100 },
    { field: 'createTime', minWidth: 160, title: '时间' },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 140,
    },
  ];
}
