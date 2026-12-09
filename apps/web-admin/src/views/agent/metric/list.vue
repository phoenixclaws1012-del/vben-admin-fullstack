<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page, useVbenForm, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, message, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  createMetric,
  deleteMetric,
  getMetricList,
  updateMetric,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';

/**
 * 指标目录。
 *
 * 新增/修改时只允许白名单表与函数，服务端还会再校验一次；
 * 删除只对超管开放。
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

const rows = ref<AgentApi.Metric[]>([]);
const editing = ref<AgentApi.Metric | null>(null);
const deleteTarget = ref<AgentApi.Metric | null>(null);

const columns = [
  { field: 'key', minWidth: 130, title: 'Key' },
  { field: 'name', minWidth: 130, title: '名称' },
  { field: 'expression', minWidth: 220, title: '口径' },
  { field: 'sourceTable', minWidth: 140, title: '取数表' },
  {
    field: 'dimensions',
    slots: { default: 'dimensions' },
    minWidth: 180,
    title: '维度',
  },
  { field: 'unit', width: 80, title: '单位' },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 90 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 140,
  },
];

const exportColumns = columns.flatMap((item) =>
  item.field ? [{ key: item.field, title: item.title }] : [],
);

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => {
          const list = await getMetricList();
          rows.value = list;
          return { items: list, total: list.length };
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: false,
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
    componentProps: {
      placeholder: 'sys_user',
    },
    fieldName: 'sourceTable',
    label: '取数表',
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'timeField',
    label: '时间字段',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: 'COUNT(*)',
    },
    fieldName: 'expression',
    help: '只允许 COUNT / SUM / AVG 等白名单函数',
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
    componentProps: {
      placeholder: '逗号分隔',
    },
    fieldName: 'synonyms',
    label: '同义词',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '逗号分隔，例如 dept_name,status',
    },
    fieldName: 'dimensions',
    formItemClass: 'col-span-2 md:col-span-2',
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
    try {
      await (editing.value
        ? updateMetric(editing.value.id, payload)
        : createMetric(payload));
      message.success('已保存');
      modalApi.close();
      gridApi.query();
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    editing.value = data ?? null;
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
      <template #dimensions="{ row }">
        <Tag v-for="item in row.dimensions" :key="item" class="mr-1">
          {{ item }}
        </Tag>
      </template>
      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'green' : 'default'">
          {{ row.status === 1 ? '启用' : '停用' }}
        </Tag>
      </template>
      <template #action="{ row }">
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

    <Modal class="w-[680px]" :title="editing ? '编辑指标' : '新增指标'">
      <Form class="mx-4" />
    </Modal>

    <DeleteModal class="w-[420px]" title="删除指标">
      <p class="text-sm">
        删除指标「{{
          deleteTarget?.name
        }}」后，历史消息里的图表仍可查看，但新问题不再命中。
      </p>
    </DeleteModal>
  </Page>
</template>
