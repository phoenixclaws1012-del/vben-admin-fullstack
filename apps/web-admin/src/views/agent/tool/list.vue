<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, Input, message, Modal, Switch, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getToolList, updateTool } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';

/**
 * 工具注册表。
 *
 * 只允许改说明与启用状态；工具行为在代码里，配置页改不了。
 */
const rows = ref<AgentApi.Tool[]>([]);
const editing = ref<AgentApi.Tool | null>(null);
const form = ref({ description: '', enabled: true });
const saving = ref(false);
const modalOpen = computed(() => !!editing.value);

const columns = [
  { field: 'key', minWidth: 150, title: 'Key' },
  { field: 'name', minWidth: 120, title: '名称' },
  { field: 'kind', slots: { default: 'kind' }, title: '类型', width: 90 },
  { field: 'description', minWidth: 320, title: '说明' },
  { field: 'enabled', slots: { default: 'enabled' }, title: '启用', width: 90 },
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
          const list = await getToolList();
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
  } as VxeTableGridOptions<AgentApi.Tool>,
});

function onEdit(row: AgentApi.Tool) {
  editing.value = row;
  form.value = { description: row.description, enabled: row.enabled };
}

async function onSave() {
  if (!editing.value) return;
  saving.value = true;
  try {
    await updateTool(editing.value.id, form.value);
    message.success('已保存');
    editing.value = null;
    gridApi.query();
  } finally {
    saving.value = false;
  }
}

function onExport() {
  exportCsv(
    'agent-tools',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="工具注册表">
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
      <template #kind="{ row }">
        <Tag>
          {{
            row.kind === 'read'
              ? '只读'
              : row.kind === 'write'
                ? '写入'
                : '交互'
          }}
        </Tag>
      </template>
      <template #enabled="{ row }">
        <Tag :color="row.enabled ? 'green' : 'default'">
          {{ row.enabled ? '启用' : '停用' }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          size="small"
          type="link"
          v-access:code="'Agent:Tool:Edit'"
          @click="onEdit(row)"
        >
          编辑
        </Button>
      </template>
    </Grid>

    <Modal
      v-model:open="modalOpen"
      :confirm-loading="saving"
      title="编辑工具"
      @ok="onSave"
    >
      <div class="space-y-3">
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">工具说明</span>
          <Input.TextArea v-model:value="form.description" :rows="5" />
        </label>
        <label class="flex items-center gap-3 text-sm">
          <span class="text-gray-500">启用</span>
          <Switch v-model:checked="form.enabled" />
        </label>
      </div>
    </Modal>
  </Page>
</template>
