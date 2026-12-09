<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page, useVbenForm, useVbenModal } from '@vben/common-ui';

import { Button, message, Tag } from 'antdv-next';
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
interface ToolFormValues {
  description: string;
  enabled: boolean;
}

const rows = ref<AgentApi.Tool[]>([]);
const editing = ref<AgentApi.Tool | null>(null);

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

const schema = [
  {
    component: 'Textarea',
    componentProps: { rows: 5 },
    fieldName: 'description',
    help: '写清什么时候用、什么时候不要用',
    label: '工具说明',
    rules: 'required',
  },
  {
    component: 'Switch',
    fieldName: 'enabled',
    label: '启用',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Tool>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const data = modalApi.getData();
    if (!data) return;
    const values = (await formApi.getValues()) as ToolFormValues;
    modalApi.lock();
    try {
      await updateTool(data.id, {
        description: values.description.trim(),
        enabled: values.enabled,
      });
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
    if (!data) return;
    editing.value = data;
    formApi.setValues({
      description: data.description,
      enabled: data.enabled,
    });
  },
});

function onEdit(row: AgentApi.Tool) {
  modalApi.setData(row).open();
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

    <Modal class="w-[560px]" :title="editing ? '编辑工具' : '工具详情'">
      <Form class="mx-4" />
    </Modal>
  </Page>
</template>
