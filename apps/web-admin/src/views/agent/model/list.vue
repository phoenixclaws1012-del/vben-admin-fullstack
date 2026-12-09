<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { reactive, ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, InputNumber, message, Modal, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getModelList, getProviderList, updateModel } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';

/**
 * 模型配置。
 *
 * 单价用于成本折算，改价只影响之后的新请求，不回算历史 run。
 */
const rows = ref<AgentApi.Model[]>([]);
const providers = ref<AgentApi.Provider[]>([]);
const editing = ref<AgentApi.Model | null>(null);
const open = ref(false);
const saving = ref(false);

const form = reactive({
  contextWindow: 32_768,
  maxOutput: 2048,
  priceIn: 8,
  priceOut: 24,
  status: 1,
});

const columns = [
  { field: 'key', minWidth: 140, title: 'Key' },
  { field: 'providerCode', minWidth: 120, title: '供应商' },
  { field: 'modelId', minWidth: 150, title: '模型名' },
  { field: 'contextWindow', title: '上下文', width: 110 },
  { field: 'maxOutput', title: '最大输出', width: 110 },
  { field: 'priceIn', title: '输入单价', width: 100 },
  { field: 'priceOut', title: '输出单价', width: 100 },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 90 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 90,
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
          const [list, providerList] = await Promise.all([
            getModelList(),
            getProviderList(),
          ]);
          rows.value = list;
          providers.value = providerList;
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
  } as VxeTableGridOptions<AgentApi.Model>,
});

function onEdit(row: AgentApi.Model) {
  editing.value = row;
  Object.assign(form, {
    contextWindow: row.contextWindow,
    maxOutput: row.maxOutput,
    priceIn: row.priceIn,
    priceOut: row.priceOut,
    status: row.status,
  });
  open.value = true;
}

async function onSave() {
  if (!editing.value) return;
  saving.value = true;
  try {
    await updateModel(editing.value.id, form);
    message.success('已保存');
    open.value = false;
    gridApi.query();
  } finally {
    saving.value = false;
  }
}

function onExport() {
  exportCsv(
    'agent-models',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="模型配置">
      <template #toolbar-tools>
        <TableToolbar>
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
      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'green' : 'default'">
          {{ row.status === 1 ? '启用' : '停用' }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          size="small"
          type="link"
          v-access:code="'Agent:Model:Edit'"
          @click="onEdit(row)"
        >
          编辑
        </Button>
      </template>
    </Grid>

    <Modal
      v-model:open="open"
      :confirm-loading="saving"
      title="编辑模型"
      @ok="onSave"
    >
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">上下文窗口</span>
          <InputNumber
            v-model:value="form.contextWindow"
            class="w-full"
            :min="1024"
          />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">最大输出</span>
          <InputNumber
            v-model:value="form.maxOutput"
            class="w-full"
            :min="64"
          />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">输入单价 / 1M token</span>
          <InputNumber v-model:value="form.priceIn" class="w-full" :min="0" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">输出单价 / 1M token</span>
          <InputNumber v-model:value="form.priceOut" class="w-full" :min="0" />
        </label>
      </div>
      <p v-if="providers.length" class="mt-3 text-xs text-gray-400">
        供应商：{{ providers.map((item) => item.code).join(' / ') }}
      </p>
    </Modal>
  </Page>
</template>
