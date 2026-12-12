import type { VbenFormProps, VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/**
 * Agent 定义列表的表格与表单配置。
 *
 * 列表页只保留编排；列、搜索项、编辑表单都在这里，
 * 改字段时不用在 800 行的 .vue 里翻。
 */

/** 列表列 */
export function useDefinitionColumns(): VxeTableGridColumns {
  return [
    { field: 'key', minWidth: 120, title: 'Key' },
    { field: 'name', minWidth: 120, title: '名称' },
    {
      field: 'published',
      slots: { default: 'published' },
      title: '生效版本',
      width: 110,
    },
    {
      field: 'draftCount',
      slots: { default: 'draftCount' },
      title: '草稿',
      width: 100,
    },
    { field: 'model', minWidth: 130, title: '主模型' },
    { field: 'fallbackModel', minWidth: 130, title: '兜底模型' },
    {
      field: 'updateTime',
      formatter: ({ cellValue }) =>
        cellValue
          ? new Date(cellValue).toLocaleString('zh-CN', { hour12: false })
          : '—',
      minWidth: 150,
      title: '更新时间',
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 260,
    },
  ];
}

/** 导出列：标题与顺序跟着表格走 */
export const definitionExportColumns = [
  { key: 'key', title: 'Key' },
  { key: 'name', title: '名称' },
  { key: 'currentVersion', title: '生效版本' },
  { key: 'draftCountText', title: '草稿数' },
  { key: 'model', title: '主模型' },
  { key: 'fallbackModel', title: '兜底模型' },
  { key: 'updateTime', title: '更新时间' },
];

/** 列表搜索项 */
export function useDefinitionSearchFormOptions(): VbenFormProps {
  return {
    schema: [
      {
        component: 'Input',
        componentProps: {
          allowClear: true,
          placeholder: '按 Key 或名称筛选',
        },
        fieldName: 'keyword',
        label: '关键词',
      },
    ],
    submitOnChange: true,
  };
}

/**
 * 新增 / 编辑表单。
 *
 * 模型与工具选项是异步的，这里只给空数组占位；
 * 弹窗打开后由 definition-form 调 updateSchema 填充。
 */
export function useDefinitionFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: {
        placeholder: '小写字母开头，例如 hr',
      },
      fieldName: 'key',
      help: '发布后不可修改；运行时与 trace 都用它',
      label: 'Key',
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'name',
      label: '名称',
      rules: 'required',
    },
    {
      component: 'Select',
      componentProps: {
        optionFilterProp: 'label',
        options: [],
        placeholder: '从模型管理选择',
        showSearch: true,
      },
      fieldName: 'model',
      formItemClass: 'col-span-2 md:col-span-2',
      label: '主模型',
      rules: 'selectRequired',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        optionFilterProp: 'label',
        options: [],
        placeholder: '可留空',
        showSearch: true,
      },
      fieldName: 'fallbackModel',
      formItemClass: 'col-span-2 md:col-span-2',
      label: '兜底模型',
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: 'all / role:admin,role:ops / dept:xxx',
      },
      fieldName: 'permissionScope',
      help: '决定哪些角色或部门能在工作台路由到它',
      label: '可见范围',
      rules: 'required',
    },
    {
      component: 'InputNumber',
      componentProps: { class: 'w-full', max: 10, min: 1 },
      fieldName: 'maxSteps',
      label: '步数上限',
      rules: 'required',
    },
    {
      component: 'InputNumber',
      componentProps: { class: 'w-full', max: 120_000, min: 1000, step: 1000 },
      fieldName: 'timeoutMs',
      label: '超时（毫秒）',
      rules: 'required',
    },
    {
      component: 'InputNumber',
      componentProps: { class: 'w-full', max: 16_000, min: 2000, step: 1000 },
      fieldName: 'tokenBudget',
      label: '上下文预算（token）',
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '逗号分隔，例如 请假,考勤,年假',
      },
      fieldName: 'routingKeywords',
      label: '路由关键词',
    },
    {
      component: 'Select',
      componentProps: {
        maxTagCount: 3,
        mode: 'multiple',
        optionFilterProp: 'label',
        options: [],
        placeholder: '从工具注册表选择',
        showSearch: true,
      },
      fieldName: 'tools',
      formItemClass: 'col-span-2 md:col-span-2',
      help: '只展示已注册工具；停用工具仍会显示，避免历史配置丢项',
      label: '工具白名单',
    },
    {
      component: 'Textarea',
      componentProps: { rows: 4 },
      fieldName: 'description',
      formItemClass: 'col-span-2 md:col-span-2',
      label: '路由描述',
      help: '给路由模型看：什么问题应该找它',
      rules: 'required',
    },
    {
      component: 'Textarea',
      componentProps: { rows: 8 },
      fieldName: 'systemPrompt',
      formItemClass: 'col-span-2 md:col-span-2',
      label: '系统提示词',
      rules: 'required',
    },
  ];
}
