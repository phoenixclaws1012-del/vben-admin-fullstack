import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/**
 * 工具注册表的表格与表单配置。
 *
 * 只允许改说明与启用状态；inputSchema / outputSchema / permissionCode
 * 是只读契约，详情抽屉里查看。
 */

/** 工具类型筛选项 */
export const kindOptions = [
  { label: '只读', value: 'read' },
  { label: '写入', value: 'write' },
  { label: '交互', value: 'interactive' },
];

/** 启停筛选项 */
export const enabledOptions = [
  { label: '启用', value: true },
  { label: '停用', value: false },
];

/** 运行概况列说明 */
export const USAGE_HELP =
  '来自运行链路的 tool 节点：近 7 天调用次数、成功率与 P95 耗时；不额外埋点，停用或改说明不影响历史统计。';

/** 列表列 */
export function useToolColumns(): VxeTableGridColumns {
  return [
    { field: 'key', minWidth: 150, title: 'Key' },
    { field: 'name', minWidth: 120, title: '名称' },
    { field: 'kind', slots: { default: 'kind' }, title: '类型', width: 90 },
    { field: 'description', minWidth: 280, title: '说明' },
    {
      field: 'usageSummary',
      slots: { default: 'usageSummary', header: 'usageHeader' },
      title: '近 7 天',
      width: 190,
    },
    {
      field: 'referenceCount',
      slots: { default: 'references' },
      title: '引用',
      width: 140,
    },
    {
      field: 'permissionCode',
      slots: { default: 'permissionCode' },
      title: '权限码',
      width: 150,
    },
    {
      field: 'enabled',
      slots: { default: 'enabled' },
      title: '启用',
      width: 90,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 210,
    },
  ];
}

/** 导出列：与表格字段顺序一致，不含操作列 */
export const toolExportColumns = [
  { key: 'key', title: 'Key' },
  { key: 'name', title: '名称' },
  { key: 'kind', title: '类型' },
  { key: 'description', title: '说明' },
  { key: 'referenceCount', title: '引用数' },
  { key: 'publishedReferenceCount', title: '已发布引用数' },
  { key: 'permissionCode', title: '权限码' },
  { key: 'enabled', title: '启用' },
];

/** 列表筛选 schema */
export function useToolFilterSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: { allowClear: true, placeholder: '按 Key / 名称搜索' },
      fieldName: 'keyword',
      label: '关键字',
    },
    {
      component: 'Select',
      componentProps: { allowClear: true, options: kindOptions },
      fieldName: 'kind',
      label: '类型',
    },
    {
      component: 'Select',
      componentProps: { allowClear: true, options: enabledOptions },
      fieldName: 'enabled',
      label: '状态',
    },
  ];
}

/** 编辑表单：只有说明与启用状态可改 */
export function useToolFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Textarea',
      componentProps: { rows: 5 },
      fieldName: 'description',
      help: '写清什么时候用、什么时候不要用',
      label: '工具说明',
      rules: 'required',
    },
    {
      component: 'Switch',
      fieldName: 'enabled',
      label: '启用',
    },
  ];
}
