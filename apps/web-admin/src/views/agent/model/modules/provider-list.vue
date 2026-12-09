<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { useVbenModal } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getProviderList } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import ProviderForm from './provider-form.vue';

const emit = defineEmits<{
  changed: [];
}>();

const [ProviderFormModal, providerFormModalApi] = useVbenModal({
  connectedComponent: ProviderForm,
  destroyOnClose: true,
});

const columns = [
  { field: 'code', minWidth: 130, title: '编码' },
  { field: 'name', minWidth: 140, title: '名称' },
  { field: 'baseUrl', minWidth: 220, title: 'Base URL' },
  {
    field: 'apiKeyMask',
    slots: { default: 'mask' },
    title: '密钥',
    width: 110,
  },
  {
    field: 'enabled',
    slots: { default: 'enabled' },
    title: '状态',
    width: 90,
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 90,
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
          const list = await getProviderList();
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
  } as VxeTableGridOptions<AgentApi.Provider>,
});

const [Modal, modalApi] = useVbenModal({
  footer: false,
});

function onAdd() {
  providerFormModalApi.setData(null).open();
}

function onEdit(row: AgentApi.Provider) {
  providerFormModalApi.setData(row).open();
}

function onSaved() {
  gridApi.query();
  emit('changed');
}

defineExpose({ modalApi });
</script>

<template>
  <Modal class="w-[900px]" title="供应商与密钥">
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
      <template #mask="{ row }">
        <Tag v-if="row.apiKeyMask" color="green">{{ row.apiKeyMask }}</Tag>
        <span v-else class="text-gray-400">未配置</span>
      </template>
      <template #enabled="{ row }">
        <Tag :color="row.enabled ? 'green' : 'default'">
          {{ row.enabled ? '启用' : '停用' }}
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
  </Modal>
</template>
