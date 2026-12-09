<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, reactive, ref } from 'vue';

import { Page } from '@vben/common-ui';

import {
  Button,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Tag,
} from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  createModel,
  getModelList,
  getProviderList,
  updateModel,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';
import ProviderModal from './components/provider-modal.vue';

/**
 * 模型配置。
 *
 * 单价用于成本折算，改价只影响之后的新请求，不回算历史 run。
 * 供应商的地址与密钥在「供应商与密钥」里维护，密钥入库即加密。
 */
const rows = ref<AgentApi.Model[]>([]);
const providers = ref<AgentApi.Provider[]>([]);
const editing = ref<AgentApi.Model | null>(null);
const creating = ref(false);
const open = ref(false);
const providerOpen = ref(false);
const saving = ref(false);

const form = reactive({
  contextWindow: 32_768,
  key: '',
  maxOutput: 2048,
  modelId: '',
  priceIn: 8,
  priceOut: 24,
  providerId: '',
  status: 1,
});

const modalTitle = computed(() => (creating.value ? '新增模型' : '编辑模型'));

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

function resetForm() {
  Object.assign(form, {
    contextWindow: 32_768,
    key: '',
    maxOutput: 2048,
    modelId: '',
    priceIn: 8,
    priceOut: 24,
    providerId: providers.value[0]?.id ?? '',
    status: 1,
  });
}

function onAdd() {
  creating.value = true;
  editing.value = null;
  resetForm();
  open.value = true;
}

function onEdit(row: AgentApi.Model) {
  creating.value = false;
  editing.value = row;
  Object.assign(form, {
    contextWindow: row.contextWindow,
    key: row.key,
    maxOutput: row.maxOutput,
    modelId: row.modelId,
    priceIn: row.priceIn,
    priceOut: row.priceOut,
    providerId: row.providerId,
    status: row.status,
  });
  open.value = true;
}

async function onSave() {
  if (!form.key.trim() || !form.modelId.trim() || !form.providerId) {
    message.warning('请填写 Key、模型名并选择供应商');
    return;
  }
  saving.value = true;
  try {
    if (creating.value) {
      await createModel({
        contextWindow: form.contextWindow,
        key: form.key.trim(),
        maxOutput: form.maxOutput,
        modelId: form.modelId.trim(),
        priceIn: form.priceIn,
        priceOut: form.priceOut,
        providerId: form.providerId,
        status: form.status,
      });
    } else if (editing.value) {
      await updateModel(editing.value.id, {
        contextWindow: form.contextWindow,
        maxOutput: form.maxOutput,
        modelId: form.modelId.trim(),
        priceIn: form.priceIn,
        priceOut: form.priceOut,
        providerId: form.providerId,
        status: form.status,
      });
    }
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

async function onProvidersChanged() {
  const list = await getProviderList();
  providers.value = list;
  gridApi.query();
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="模型配置">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Model:Create'"
              type="primary"
              @click="onAdd"
            >
              新增模型
            </Button>
            <Button
              v-access:code="'Agent:Model:Edit'"
              @click="providerOpen = true"
            >
              供应商与密钥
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
      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'green' : 'default'">
          {{ row.status === 1 ? '启用' : '停用' }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Model:Edit'"
          size="small"
          type="link"
          @click="onEdit(row)"
        >
          编辑
        </Button>
      </template>
    </Grid>

    <Modal
      v-model:open="open"
      :confirm-loading="saving"
      :title="modalTitle"
      width="720px"
      @ok="onSave"
    >
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">模型 Key</span>
          <Input
            v-model:value="form.key"
            :disabled="!creating"
            placeholder="例如 standard-chat"
          />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">供应商</span>
          <Select
            v-model:value="form.providerId"
            class="w-full"
            :options="
              providers.map((item) => ({
                label: `${item.name}（${item.code}）`,
                value: item.id,
              }))
            "
            placeholder="选择供应商"
          />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">供应商模型名</span>
          <Input v-model:value="form.modelId" placeholder="例如 gpt-4.1" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">状态</span>
          <Select
            v-model:value="form.status"
            class="w-full"
            :options="[
              { label: '启用', value: 1 },
              { label: '停用', value: 0 },
            ]"
          />
        </label>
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
      <p class="mt-3 text-xs text-gray-400">
        供应商地址与 API Key 在「供应商与密钥」里配置，保存后下一个请求生效。
      </p>
    </Modal>

    <ProviderModal v-model:open="providerOpen" @changed="onProvidersChanged" />
  </Page>
</template>
