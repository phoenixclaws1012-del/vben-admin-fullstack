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
  getDefinitionList,
  publishDefinition,
  updateDefinition,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';

/**
 * Agent 定义列表。
 *
 * 定义是配置记录：可改提示词、模型、工具白名单与预算，发布后生效。
 */
interface DefinitionFormValues {
  description: string;
  fallbackModel?: string;
  maxSteps: number;
  model: string;
  name: string;
  permissionScope?: string;
  routingKeywords?: string;
  systemPrompt: string;
  timeoutMs: number;
  tokenBudget: number;
  tools?: string;
}

const rows = ref<AgentApi.Definition[]>([]);

const columns = [
  { field: 'key', minWidth: 120, title: 'Key' },
  { field: 'name', minWidth: 120, title: '名称' },
  { field: 'version', title: '版本', width: 80 },
  { field: 'model', minWidth: 140, title: '主模型' },
  { field: 'fallbackModel', minWidth: 140, title: '兜底模型' },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 100 },
  { field: 'updateTime', minWidth: 160, title: '更新时间' },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 150,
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
          const list = await getDefinitionList();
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
  } as VxeTableGridOptions<AgentApi.Definition>,
});

const schema = [
  {
    component: 'Input',
    fieldName: 'name',
    label: '名称',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '模型 key，例如 zai-org-glm-5.3-flash',
    },
    fieldName: 'model',
    label: '主模型 key',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '可留空',
    },
    fieldName: 'fallbackModel',
    label: '兜底模型 key',
  },
  {
    component: 'Input',
    componentProps: {
      disabled: true,
    },
    fieldName: 'permissionScope',
    label: '可见范围',
  },
  {
    component: 'InputNumber',
    componentProps: { class: 'w-full', max: 10, min: 1 },
    fieldName: 'maxSteps',
    label: '步数上限',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { class: 'w-full', max: 120_000, min: 1000, step: 1000 },
    fieldName: 'timeoutMs',
    label: '超时（毫秒）',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { class: 'w-full', max: 16_000, min: 2000, step: 1000 },
    fieldName: 'tokenBudget',
    label: '上下文预算（token）',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '逗号分隔',
    },
    fieldName: 'routingKeywords',
    label: '路由关键词',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '逗号分隔，例如 search_metrics,query_metric',
    },
    fieldName: 'tools',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '工具白名单',
  },
  {
    component: 'Input',
    fieldName: 'description',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '描述',
    rules: 'required',
  },
  {
    component: 'Textarea',
    componentProps: { rows: 8 },
    fieldName: 'systemPrompt',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '系统提示词',
    rules: 'required',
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

const [Modal, modalApi] = useVbenModal<AgentApi.Definition>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const data = modalApi.getData();
    if (!data) return;
    const values = (await formApi.getValues()) as DefinitionFormValues;
    modalApi.lock();
    try {
      await updateDefinition(data.id, {
        description: values.description,
        fallbackModel: values.fallbackModel?.trim() || null,
        maxSteps: values.maxSteps,
        model: values.model.trim(),
        name: values.name.trim(),
        routingKeywords: splitList(values.routingKeywords ?? ''),
        systemPrompt: values.systemPrompt,
        timeoutMs: values.timeoutMs,
        tokenBudget: values.tokenBudget,
        tools: splitList(values.tools ?? ''),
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
    formApi.setValues({
      description: data.description,
      fallbackModel: data.fallbackModel ?? '',
      maxSteps: data.maxSteps,
      model: data.model,
      name: data.name,
      permissionScope: data.permissionScope,
      routingKeywords: data.routingKeywords.join(','),
      systemPrompt: data.systemPrompt,
      timeoutMs: data.timeoutMs,
      tokenBudget: data.tokenBudget,
      tools: data.tools.join(','),
    });
  },
});

function onEdit(row: AgentApi.Definition) {
  modalApi.setData(row).open();
}

async function onPublish(row: AgentApi.Definition) {
  await publishDefinition(row.id);
  message.success('已发布');
  gridApi.query();
}

function splitList(text: string) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function onExport() {
  exportCsv(
    'agent-definitions',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="Agent 定义">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Definition:Edit'"
              type="primary"
              @click="onEdit(rows[0]!)"
              :disabled="!rows.length"
            >
              <Plus class="size-5" />
              编辑当前版本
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
        <Tag :color="row.status === 'published' ? 'green' : 'default'">
          {{ row.status === 'published' ? '已发布' : '草稿' }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Definition:Edit'"
          size="small"
          type="link"
          @click="onEdit(row)"
        >
          编辑
        </Button>
        <Button
          v-if="row.status !== 'published'"
          v-access:code="'Agent:Definition:Publish'"
          size="small"
          type="link"
          @click="onPublish(row)"
        >
          发布
        </Button>
      </template>
    </Grid>

    <Modal class="w-[760px]" title="编辑 Agent 定义">
      <Form class="mx-4" />
    </Modal>
  </Page>
</template>
