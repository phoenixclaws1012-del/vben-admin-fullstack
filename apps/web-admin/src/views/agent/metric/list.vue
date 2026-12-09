<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { reactive, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Input, message, Modal, Tag } from 'antdv-next';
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
const rows = ref<AgentApi.Metric[]>([]);
const editing = ref<AgentApi.Metric | null>(null);
const saving = ref(false);

const form = reactive({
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

const open = ref(false);

function onCreate() {
  editing.value = null;
  Object.assign(form, {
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
  open.value = true;
}

function onEdit(row: AgentApi.Metric) {
  editing.value = row;
  Object.assign(form, {
    dimensions: row.dimensions.join(','),
    expression: row.expression,
    key: row.key,
    name: row.name,
    scopeTag: row.scopeTag,
    sourceTable: row.sourceTable,
    synonyms: row.synonyms.join(','),
    timeField: row.timeField,
    unit: row.unit,
  });
  open.value = true;
}

async function onSave() {
  saving.value = true;
  try {
    const payload = {
      dimensions: splitList(form.dimensions),
      expression: form.expression,
      key: form.key,
      name: form.name,
      scopeTag: form.scopeTag as AgentApi.Metric['scopeTag'],
      sourceTable: form.sourceTable,
      synonyms: splitList(form.synonyms),
      timeField: form.timeField,
      unit: form.unit,
    };
    await (editing.value
      ? updateMetric(editing.value.id, payload)
      : createMetric(payload));
    message.success('已保存');
    open.value = false;
    gridApi.query();
  } finally {
    saving.value = false;
  }
}

async function onDelete(row: AgentApi.Metric) {
  Modal.confirm({
    content: `删除指标 ${row.name} 后，历史消息里的图表仍可查看，但新问题不再命中。`,
    onOk: async () => {
      await deleteMetric(row.id);
      message.success('已删除');
      gridApi.query();
    },
    title: '删除指标',
  });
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

    <Modal
      v-model:open="open"
      :confirm-loading="saving"
      :title="editing ? '编辑指标' : '新增指标'"
      width="640px"
      @ok="onSave"
    >
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">Key</span>
          <Input v-model:value="form.key" :disabled="!!editing" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">名称</span>
          <Input v-model:value="form.name" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">取数表</span>
          <Input v-model:value="form.sourceTable" placeholder="sys_user" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">时间字段</span>
          <Input v-model:value="form.timeField" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">聚合表达式</span>
          <Input v-model:value="form.expression" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">单位</span>
          <Input v-model:value="form.unit" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">同义词（逗号分隔）</span>
          <Input v-model:value="form.synonyms" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">维度（逗号分隔）</span>
          <Input v-model:value="form.dimensions" />
        </label>
      </div>
    </Modal>
  </Page>
</template>
