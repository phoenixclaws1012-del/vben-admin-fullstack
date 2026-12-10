<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page, useVbenForm, useVbenModal } from '@vben/common-ui';
import { IconifyIcon, Plus } from '@vben/icons';

import { Alert, Button, Switch, Tag, Tooltip } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  createMetric,
  deleteMetric,
  getMetricList,
  updateMetric,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { MODAL_WIDTH } from '../shared/layout';
import { ENABLED_META } from '../shared/status';
import PreviewDrawer from './components/preview-drawer.vue';

/**
 * 指标目录。
 *
 * 表达式 / 取数表 / 列名的白名单规则在后端取数生成 SQL 时校验，
 * 下表文案与 apps/api/src/modules/agent-tools/metric-sql.guard.ts 保持一致。
 */
interface MetricFormValues {
  dimensions?: string;
  expression: string;
  key: string;
  name: string;
  scopeTag: AgentApi.Metric['scopeTag'];
  sourceTable: string;
  synonyms?: string;
  timeField: string;
  unit: string;
}

/** 列表前端筛选条件（接口返回全量数组，筛选在页面内完成） */
interface MetricFilterValues {
  keyword?: string;
  status?: 0 | 1 | '';
}

/** 表达式规则：白名单函数、写法与限制（与后端 assertSafeExpression 一致） */
const EXPRESSION_HELP =
  '白名单函数：COUNT、SUM、AVG、MAX、MIN、ROUND、COALESCE、FILTER；示例 COUNT(*)、SUM(amount)、COUNT(*) FILTER (WHERE status = 0)。不超过 300 字符，不得含分号、注释或 SELECT、UNION 等语句关键字。';

/** 取数表白名单（与后端 assertSafeTable 一致） */
const TABLE_HELP =
  '仅允许白名单表：sys_user、sys_login_log、sys_log、sys_transfer_task。';

/** 时间字段列名规则（与后端 assertSafeColumn 一致） */
const TIME_FIELD_HELP =
  '取数表中的时间列名，小写字母开头，仅含小写字母、数字、下划线，如 create_time。';

/** 维度规则：查询侧只识别 dept_id、username */
const DIMENSIONS_HELP =
  '逗号分隔；当前只识别 dept_id（部门）、username（用户名），其它维度名取数时会报未知维度。';

const SCOPE_TAG_LABELS: Record<AgentApi.Metric['scopeTag'], string> = {
  log: '按日志过滤（log）',
  none: '不注入（none）',
  user: '按用户过滤（user）',
};

const rows = ref<AgentApi.Metric[]>([]);
const editing = ref<AgentApi.Metric | null>(null);
const deleteTarget = ref<AgentApi.Metric | null>(null);
/** 正在切换启停的指标 id，防止连点 */
const toggling = ref<Set<string>>(new Set());
/** 保存期校验未通过的问题列表（后端 422 details.issues） */
const formIssues = ref<{ field: string; message: string }[]>([]);
/** 试算抽屉实例 */
const previewDrawer = ref<InstanceType<typeof PreviewDrawer> | null>(null);

/** 校验字段到中文标签的映射 */
const FIELD_LABELS: Record<string, string> = {
  dimensions: '维度',
  expression: '聚合表达式',
  sourceTable: '取数表',
  timeField: '时间字段',
};

/** 删除确认弹窗的正文，避免模板换行把中文文案拆出空格 */
const deleteSummary = computed(() => {
  const row = deleteTarget.value;
  if (!row) return '';
  return `删除指标「${row.name}」（key：${row.key}）后，历史消息里的图表仍可查看，但新问题不再命中该指标。`;
});

const { hasAccessByCodes } = useAccess();
const canEdit = computed(() => hasAccessByCodes(['Agent:Metric:Edit']));

/** 启用 / 停用的文案与颜色统一走 shared/status.ts */
function enabledMeta(status: number) {
  return ENABLED_META[status === 1 ? 'enabled' : 'disabled'];
}

const statusOptions = [
  { label: '启用', value: 1 },
  { label: '停用', value: 0 },
];

const filterSchema: VbenFormSchema[] = [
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

const columns = [
  { field: 'key', minWidth: 130, title: 'Key' },
  { field: 'name', minWidth: 130, title: '名称' },
  {
    field: 'expression',
    minWidth: 220,
    slots: { header: 'expressionHeader', default: 'expression' },
    title: '口径',
  },
  { field: 'sourceTable', minWidth: 140, title: '取数表' },
  {
    field: 'dimensions',
    minWidth: 180,
    slots: { header: 'dimensionsHeader', default: 'dimensions' },
    title: '维度',
  },
  { field: 'unit', width: 80, title: '单位' },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 90 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 210,
  },
];

const exportColumns = columns.flatMap((item) =>
  item.field ? [{ key: item.field, title: item.title }] : [],
);

function filterMetrics(list: AgentApi.Metric[], values: MetricFilterValues) {
  const keyword = (values.keyword ?? '').trim().toLowerCase();
  return list.filter((item) => {
    if (
      keyword &&
      !(
        item.key.toLowerCase().includes(keyword) ||
        item.name.toLowerCase().includes(keyword)
      )
    ) {
      return false;
    }
    if (
      values.status !== undefined &&
      values.status !== '' &&
      item.status !== values.status
    ) {
      return false;
    }
    return true;
  });
}

const [Grid, gridApi] = useVbenVxeGrid<AgentApi.Metric, MetricFilterValues>({
  formOptions: {
    schema: filterSchema,
    submitOnChange: true,
  },
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async (_params, formValues: MetricFilterValues) => {
          const list = await getMetricList();
          const filtered = filterMetrics(list, formValues ?? {});
          rows.value = filtered;
          return { items: filtered, total: filtered.length };
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.Metric>,
});

const schema = [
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
    component: 'Select',
    componentProps: {
      options: [
        { label: '按用户过滤（user）', value: 'user' },
        { label: '按日志过滤（log）', value: 'log' },
        { label: '不注入（none）', value: 'none' },
      ],
    },
    fieldName: 'scopeTag',
    help: '决定 SQL 层追加哪类数据范围条件',
    label: '数据范围',
    rules: 'selectRequired',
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

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2 md:col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2 gap-x-4',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Metric | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as MetricFormValues;
    const payload = {
      dimensions: splitList(values.dimensions ?? ''),
      expression: values.expression.trim(),
      key: values.key.trim(),
      name: values.name.trim(),
      scopeTag: values.scopeTag,
      sourceTable: values.sourceTable.trim(),
      synonyms: splitList(values.synonyms ?? ''),
      timeField: values.timeField.trim(),
      unit: values.unit.trim(),
    };
    modalApi.lock();
    formIssues.value = [];
    try {
      await (editing.value
        ? updateMetric(editing.value.id, payload)
        : createMetric(payload));
      message.success('已保存');
      modalApi.close();
      gridApi.query();
    } catch (error) {
      // 校验不通过：保留弹窗与已填表单，展示后端返回的逐项问题；
      // HTTP 错误的全局提示已由请求拦截器弹出，这里只补 issues 明细
      formIssues.value = readIssues(error);
      if (!isHandledHttpError(error)) {
        message.error('保存失败，请稍后重试');
      }
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    editing.value = data ?? null;
    formIssues.value = [];
    formApi.updateSchema([
      {
        componentProps: {
          disabled: Boolean(data),
        },
        fieldName: 'key',
      },
    ]);
    if (data) {
      formApi.setValues({
        dimensions: data.dimensions.join(','),
        expression: data.expression,
        key: data.key,
        name: data.name,
        scopeTag: data.scopeTag,
        sourceTable: data.sourceTable,
        synonyms: data.synonyms.join(','),
        timeField: data.timeField,
        unit: data.unit,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        dimensions: '',
        expression: 'COUNT(*)',
        key: '',
        name: '',
        scopeTag: 'user',
        sourceTable: 'sys_user',
        synonyms: '',
        timeField: 'create_time',
        unit: '人',
      });
    }
  },
});

const [DeleteModal, deleteModalApi] = useVbenModal<AgentApi.Metric | null>({
  async onConfirm() {
    const row = deleteTarget.value;
    if (!row) return;
    deleteModalApi.lock();
    try {
      await deleteMetric(row.id);
      message.success('已删除');
      deleteModalApi.close();
      gridApi.query();
    } finally {
      deleteModalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    deleteTarget.value = deleteModalApi.getData() ?? null;
  },
});

function onCreate() {
  modalApi.setData(null).open();
}

function onEdit(row: AgentApi.Metric) {
  modalApi.setData(row).open();
}

function onDelete(row: AgentApi.Metric) {
  deleteModalApi.setData(row).open();
}

function onPreview(row: AgentApi.Metric) {
  previewDrawer.value?.show(row);
}

/** 从 422 响应里取 `details.issues`，非该结构时返回空数组 */
function readIssues(error: unknown): { field: string; message: string }[] {
  const data = (
    error as {
      response?: { data?: { details?: { issues?: unknown } } };
    }
  )?.response?.data;
  const issues = data?.details?.issues;
  if (!Array.isArray(issues)) return [];
  return issues.filter(
    (item): item is { field: string; message: string } =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as { field?: unknown }).field === 'string' &&
      typeof (item as { message?: unknown }).message === 'string',
  );
}

/** 列表内直接启停：成功才落盘，失败回滚原状态并提示错误 */
async function onToggle(row: AgentApi.Metric, next: 0 | 1) {
  if (toggling.value.has(row.id)) return;
  const previous = row.status;
  toggling.value.add(row.id);
  try {
    await updateMetric(row.id, { status: next });
    row.status = next;
    message.success(next === 1 ? '已启用' : '已停用');
  } catch (error) {
    row.status = previous;
    // HTTP 错误由请求拦截器统一弹出可读原因，这里只兜底非 HTTP 异常
    if (!isHandledHttpError(error)) {
      message.error('操作失败，状态未变更');
    }
    gridApi.query();
  } finally {
    toggling.value.delete(row.id);
  }
}

function splitList(text: string) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function onExport() {
  exportCsv(
    'agent-metrics',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="指标目录">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Metric:Create'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              新增指标
            </Button>
          </template>
          <template #icons>
            <VxeButton
              circle
              icon="vxe-icon-download"
              title="导出 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #expressionHeader>
        <span class="inline-flex items-center gap-1">
          口径
          <Tooltip :title="EXPRESSION_HELP">
            <IconifyIcon
              class="size-3.5 text-muted-foreground"
              icon="lucide:help-circle"
            />
          </Tooltip>
        </span>
      </template>
      <template #expression="{ row }">
        <span class="break-all font-mono text-xs text-muted-foreground">{{
          row.expression
        }}</span>
      </template>
      <template #dimensionsHeader>
        <span class="inline-flex items-center gap-1">
          维度
          <Tooltip :title="DIMENSIONS_HELP">
            <IconifyIcon
              class="size-3.5 text-muted-foreground"
              icon="lucide:help-circle"
            />
          </Tooltip>
        </span>
      </template>
      <template #dimensions="{ row }">
        <Tag v-for="item in row.dimensions" :key="item" class="mr-1">
          {{ item }}
        </Tag>
      </template>
      <template #status="{ row }">
        <Switch
          v-if="canEdit"
          :checked="row.status === 1"
          :loading="toggling.has(row.id)"
          :disabled="toggling.has(row.id)"
          @change="(checked) => onToggle(row, checked ? 1 : 0)"
        />
        <Tag v-else :color="enabledMeta(row.status).tag">
          {{ enabledMeta(row.status).label }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          size="small"
          type="link"
          v-access:code="'Agent:Metric:Edit'"
          @click="onPreview(row)"
        >
          试算
        </Button>
        <Button
          size="small"
          type="link"
          v-access:code="'Agent:Metric:Edit'"
          @click="onEdit(row)"
        >
          编辑
        </Button>
        <Button
          danger
          size="small"
          type="link"
          v-access:code="'Agent:Metric:Delete'"
          @click="onDelete(row)"
        >
          删除
        </Button>
      </template>
    </Grid>

    <Modal :class="MODAL_WIDTH.lg" :title="editing ? '编辑指标' : '新增指标'">
      <Alert
        v-if="formIssues.length"
        class="mx-4 mb-2"
        show-icon
        type="error"
        message="指标配置未通过校验，请检查下列字段"
      >
        <template #description>
          <ul class="list-disc pl-5">
            <li v-for="issue in formIssues" :key="issue.field">
              {{ FIELD_LABELS[issue.field] ?? issue.field }}：{{
                issue.message
              }}
            </li>
          </ul>
        </template>
      </Alert>
      <Form class="mx-4" />
    </Modal>

    <PreviewDrawer ref="previewDrawer" />

    <DeleteModal :class="MODAL_WIDTH.sm" title="删除指标">
      <div class="space-y-2 text-sm">
        <p>{{ deleteSummary }}</p>
        <p class="text-muted-foreground">
          取数表：{{ deleteTarget?.sourceTable }}；数据范围：{{
            SCOPE_TAG_LABELS[deleteTarget?.scopeTag ?? 'none']
          }}
        </p>
      </div>
    </DeleteModal>
  </Page>
</template>
