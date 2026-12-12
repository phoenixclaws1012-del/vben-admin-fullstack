<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { h, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Button, Modal, Switch, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getProviderList, updateProvider } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';

import { MODAL_WIDTH } from '../../shared/layout';
import { ENABLED_META } from '../../shared/status';
import { modelsCountByProvider } from '../model';
import { fetchModelList } from './impact';
import ProviderForm from './provider-form.vue';
import StopConfirmContent from './stop-confirm-content.vue';

const emit = defineEmits<{
  changed: [];
}>();

const [ProviderFormModal, providerFormModalApi] = useVbenModal({
  connectedComponent: ProviderForm,
  destroyOnClose: true,
});

const models = ref<AgentApi.Model[]>([]);
const modelsLoaded = ref(true);
/** 正在启停的供应商 id，防止重复提交 */
const pendingId = ref<null | string>(null);

const columns = [
  { field: 'code', minWidth: 120, title: '编码' },
  { field: 'name', minWidth: 130, title: '名称' },
  {
    field: 'baseUrl',
    slots: { default: 'baseUrl' },
    minWidth: 200,
    title: 'Base URL',
  },
  {
    field: 'apiKeyMask',
    slots: { default: 'mask' },
    title: '密钥',
    width: 110,
  },
  {
    field: 'timeoutMs',
    slots: { default: 'timeout' },
    title: '超时',
    width: 90,
  },
  {
    field: 'maxRetries',
    slots: { default: 'maxRetries' },
    title: '最大重试',
    width: 90,
  },
  {
    field: 'enabled',
    slots: { default: 'enabled' },
    title: '状态',
    width: 110,
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 80,
  },
];

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns,
    height: 340,
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => {
          const [providers, modelResult] = await Promise.all([
            getProviderList(),
            fetchModelList(),
          ]);
          models.value = modelResult.items;
          modelsLoaded.value = modelResult.loaded;
          return { items: providers, total: providers.length };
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
  } as VxeTableGridOptions<AgentApi.Provider>,
});

const [ProviderModal, providerModalApi] = useVbenModal({
  footer: false,
});

function formatTimeout(ms: number) {
  const value = Number(ms ?? 0);
  if (value >= 1000) {
    return `${Number((value / 1000).toFixed(1))}s`;
  }
  return `${value}ms`;
}

function onAdd() {
  providerFormModalApi.setData(null).open();
}

function onEdit(row: AgentApi.Provider) {
  providerFormModalApi.setData(row).open();
}

/** 列表直接启停；失败回滚到原状态并提示 */
async function onToggleProvider(row: AgentApi.Provider) {
  const willEnable = row.enabled;
  if (willEnable) {
    await applyProvider(row, true);
    return;
  }
  const count = modelsCountByProvider(models.value, row.id);
  Modal.confirm({
    title: '停用供应商',
    okText: '确认停用',
    okButtonProps: { danger: true },
    maskClosable: false,
    content: h(StopConfirmContent, {
      kind: 'provider',
      modelCount: count,
      modelCountLoaded: modelsLoaded.value,
      name: row.name,
    }),
    async onOk() {
      await applyProvider(row, false);
    },
  });
}

async function applyProvider(row: AgentApi.Provider, enabled: boolean) {
  if (pendingId.value) return;
  pendingId.value = row.id;
  const previous = row.enabled;
  try {
    await updateProvider(row.id, { enabled });
    row.enabled = enabled;
    message.success(enabled ? '供应商已启用' : '供应商已停用');
  } catch {
    row.enabled = previous;
    message.error('操作失败，供应商状态未变更');
    gridApi.query();
  } finally {
    pendingId.value = null;
  }
}

function onSaved() {
  gridApi.query();
  emit('changed');
}

defineExpose({ providerModalApi });
</script>

<template>
  <ProviderModal :class="MODAL_WIDTH.lg" title="供应商与密钥">
    <ProviderFormModal @success="onSaved" />
    <Grid table-title="供应商">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Model:Create'"
              type="primary"
              @click="onAdd"
            >
              新增供应商
            </Button>
          </template>
        </TableToolbar>
      </template>
      <template #baseUrl="{ row }">
        <span class="block truncate" :title="row.baseUrl">{{
          row.baseUrl
        }}</span>
      </template>
      <template #mask="{ row }">
        <Tag v-if="row.apiKeyMask">{{ row.apiKeyMask }}</Tag>
        <span v-else class="text-muted-foreground">未配置</span>
      </template>
      <template #timeout="{ row }">
        <span class="font-mono text-xs text-muted-foreground">
          {{ formatTimeout(row.timeoutMs) }}
        </span>
      </template>
      <template #maxRetries="{ row }">
        <span class="font-mono text-xs text-muted-foreground">
          {{ row.maxRetries }}
        </span>
      </template>
      <template #enabled="{ row }">
        <Switch
          v-access:code="'Agent:Model:Edit'"
          :checked="row.enabled"
          :disabled="pendingId === row.id"
          :loading="pendingId === row.id"
          :checked-children="ENABLED_META.enabled.label"
          :un-checked-children="ENABLED_META.disabled.label"
          size="small"
          @change="onToggleProvider(row)"
        />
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
  </ProviderModal>
</template>
