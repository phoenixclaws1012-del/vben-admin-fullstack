import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';

/**
 * 指标目录的表格与表单配置。
 *
 * 表达式 / 取数表 / 列名规则与后端
 * `apps/api/src/modules/agent-tools/metric-sql.guard.ts` 保持一致；
 * 数据范围由取数表在代码里登记的策略决定，表单不再开放选择。
 */

/** 表达式规则：白名单函数、写法与限制（仅 custom 口径使用） */
export const EXPRESSION_HELP =
  '仅「自定义表达式」需要填写。白名单函数：COUNT、SUM、AVG、MAX、MIN、ROUND、COALESCE、FILTER；示例 COUNT(*)、SUM(amount)、COUNT(*) FILTER (WHERE status = 0)。不超过 300 字符，不得含分号、注释或 SELECT、UNION 等语句关键字。';

/** 聚合方式 */
export const AGGREGATION_OPTIONS = [
  { label: '计数 COUNT(*)', value: 'count' },
  { label: '去重计数 COUNT(DISTINCT)', value: 'count_distinct' },
  { label: '求和 SUM', value: 'sum' },
  { label: '平均 AVG', value: 'avg' },
  { label: '最大 MAX', value: 'max' },
  { label: '最小 MIN', value: 'min' },
  { label: '自定义表达式', value: 'custom' },
];

/** 结构化聚合说明 */
export const AGGREGATION_HELP =
  '结构化口径由服务端编译成聚合表达式：选聚合方式、度量列与过滤条件，不再手写 SQL。只有历史特殊写法才选「自定义表达式」。';

/** 度量列说明 */
export const MEASURE_HELP =
  '取数表中的列名，如 id、amount；计数可填 *。除计数外，聚合方式必须填写真实列。';

/** 过滤条件说明 */
export const FILTERS_HELP =
  'JSON 数组，最多 5 条；操作符 eq / neq / gt / gte / lt / lte / in / is_null / not_null。示例：[{"column":"status","op":"eq","value":0}]。值会参数化，不拼进 SQL。';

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
  aggregation: '聚合方式',
  dimensions: '维度',
  expression: '聚合表达式',
  filters: '过滤条件',
  key: 'Key',
  measure: '度量列',
  name: '指标名',
  sourceTable: '取数表',
  status: '状态',
  synonyms: '同义词',
  timeField: '时间字段',
  unit: '单位',
};

/** 启停筛选项 */
export const statusOptions = [
  { label: '启用', value: 1 },
  { label: '停用', value: 0 },
];

/** 列表列：默认业务视角，技术字段进详情抽屉 */
export function useMetricColumns(): VxeTableGridColumns {
  return [
    {
      align: 'left',
      field: 'name',
      minWidth: 260,
      slots: { default: 'name' },
      title: '指标',
    },
    { align: 'left', field: 'key', minWidth: 105, title: 'Key' },
    {
      align: 'left',
      field: 'expression',
      minWidth: 220,
      slots: { default: 'summary' },
      title: '业务口径',
    },
    {
      align: 'left',
      field: 'dimensions',
      minWidth: 165,
      slots: { default: 'dimensions' },
      title: '维度',
    },
    { field: 'unit', title: '单位', width: 60 },
    {
      field: 'usage',
      slots: { default: 'usage' },
      title: '近 7 天',
      width: 80,
    },
    {
      field: 'evalCaseCount',
      slots: { default: 'evalCases' },
      title: '评测引用',
      width: 80,
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: '状态',
      width: 84,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 220,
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
      component: 'Select',
      componentProps: { options: AGGREGATION_OPTIONS },
      defaultValue: 'count',
      fieldName: 'aggregation',
      help: AGGREGATION_HELP,
      label: '聚合方式',
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: { placeholder: '* 或列名，如 id' },
      dependencies: {
        show: (values: Record<string, any>) => values.aggregation !== 'custom',
        triggerFields: ['aggregation'],
      },
      fieldName: 'measure',
      help: MEASURE_HELP,
      label: '度量列',
    },
    {
      component: 'Textarea',
      componentProps: { placeholder: '[]', rows: 4 },
      dependencies: {
        show: (values: Record<string, any>) => values.aggregation !== 'custom',
        triggerFields: ['aggregation'],
      },
      fieldName: 'filters',
      formItemClass: 'col-span-2 md:col-span-2',
      help: FILTERS_HELP,
      label: '过滤条件',
    },
    {
      component: 'Textarea',
      componentProps: { placeholder: 'COUNT(*)', rows: 4 },
      dependencies: {
        show: (values: Record<string, any>) => values.aggregation === 'custom',
        triggerFields: ['aggregation'],
      },
      fieldName: 'expression',
      formItemClass: 'col-span-2 md:col-span-2',
      help: EXPRESSION_HELP,
      label: '自定义表达式',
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
