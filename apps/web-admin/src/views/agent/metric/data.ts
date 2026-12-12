import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/**
 * 指标目录的表格与表单配置。
 *
 * 表达式 / 取数表 / 列名规则与后端
 * `apps/api/src/modules/agent-tools/metric-sql.guard.ts` 保持一致；
 * 数据范围由取数表在代码里登记的策略决定，表单不再开放选择。
 */

/** 表达式规则：白名单函数、写法与限制 */
export const EXPRESSION_HELP =
  '白名单函数：COUNT、SUM、AVG、MAX、MIN、ROUND、COALESCE、FILTER；示例 COUNT(*)、SUM(amount)、COUNT(*) FILTER (WHERE status = 0)。不超过 300 字符，不得含分号、注释或 SELECT、UNION 等语句关键字。';

/** 取数表白名单：范围策略随表固定 */
export const TABLE_HELP =
  '仅允许白名单表：sys_user、sys_login_log、sys_log、sys_transfer_task。数据范围由取数表自动决定（按本人 / 所属部门），不可配置。';

/** 时间字段列名规则 */
export const TIME_FIELD_HELP =
  '取数表中的时间列名，小写字母开头，仅含小写字母、数字、下划线，如 create_time。';

/** 维度规则：查询侧只识别 dept_id、username */
export const DIMENSIONS_HELP =
  '逗号分隔；当前只识别 dept_id（部门）、username（用户名），其它维度名取数时会报未知维度。';

/** 数据范围固定口径说明：策略跟表走，后台不提供关闭入口 */
export const SCOPE_FIXED_HELP =
  '数据范围由取数表决定：用户表按本人 / 所属部门，日志与任务表按操作人所属部门；不提供「不注入范围」的配置项。';

/** 校验字段到中文标签的映射 */
export const FIELD_LABELS: Record<string, string> = {
  dimensions: '维度',
  expression: '聚合表达式',
  sourceTable: '取数表',
  timeField: '时间字段',
};

/** 启停筛选项 */
export const statusOptions = [
  { label: '启用', value: 1 },
  { label: '停用', value: 0 },
];

/** 列表列 */
export function useMetricColumns(): VxeTableGridColumns {
  return [
    { field: 'key', minWidth: 120, title: 'Key' },
    { field: 'name', minWidth: 120, title: '名称' },
    {
      field: 'expression',
      minWidth: 200,
      slots: { default: 'expression', header: 'expressionHeader' },
      title: '口径',
    },
    { field: 'sourceTable', minWidth: 130, title: '取数表' },
    {
      field: 'dimensions',
      minWidth: 160,
      slots: { default: 'dimensions', header: 'dimensionsHeader' },
      title: '维度',
    },
    { field: 'unit', title: '单位', width: 80 },
    {
      field: 'status',
      slots: { default: 'status' },
      title: '状态',
      width: 100,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 160,
    },
  ];
}

/** 导出列：与表格字段顺序一致，不含操作列 */
export const metricExportColumns = [
  { key: 'key', title: 'Key' },
  { key: 'name', title: '名称' },
  { key: 'expression', title: '口径' },
  { key: 'sourceTable', title: '取数表' },
  { key: 'dimensions', title: '维度' },
  { key: 'unit', title: '单位' },
  { key: 'status', title: '状态' },
];

/** 列表筛选 schema */
export function useMetricFilterSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: { allowClear: true, placeholder: '按 Key / 名称搜索' },
      fieldName: 'keyword',
      label: '关键字',
    },
    {
      component: 'Select',
      componentProps: { allowClear: true, options: statusOptions },
      fieldName: 'status',
      label: '状态',
    },
  ];
}

/** 新增 / 编辑表单 */
export function useMetricFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: {
        placeholder: '小写下划线，例如 new_users',
      },
      fieldName: 'key',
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
      component: 'Input',
      componentProps: { placeholder: 'sys_user' },
      fieldName: 'sourceTable',
      help: TABLE_HELP,
      label: '取数表',
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'timeField',
      help: TIME_FIELD_HELP,
      label: '时间字段',
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: { placeholder: 'COUNT(*)' },
      fieldName: 'expression',
      help: EXPRESSION_HELP,
      label: '聚合表达式',
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'unit',
      label: '单位',
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: { placeholder: '逗号分隔' },
      fieldName: 'synonyms',
      label: '同义词',
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '逗号分隔，例如 dept_id,username',
      },
      fieldName: 'dimensions',
      formItemClass: 'col-span-2 md:col-span-2',
      help: DIMENSIONS_HELP,
      label: '维度',
    },
  ];
}
