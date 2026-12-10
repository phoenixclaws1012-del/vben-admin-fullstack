<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { Page, useVbenForm, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, message, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  createDefinition,
  getDefinitionList,
  getModelList,
  getToolList,
  publishDefinition,
  updateDefinition,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';

/**
 * Agent 定义列表。
 *
 * 定义是配置记录：模型引用模型管理，工具引用工具注册表；
 * 发布后进入统一工作台的路由候选，不需要新增菜单或会话入口。
 */
interface DefinitionFormValues {
  description: string;
  fallbackModel?: string;
  key: string;
  maxSteps: number;
  model: string;
  name: string;
  permissionScope?: string;
  routingKeywords?: string;
  systemPrompt: string;
  timeoutMs: number;
  tokenBudget: number;
  tools?: string[];
}

interface SelectOption {
  disabled?: boolean;
  label: string;
  value: string;
}

const rows = ref<AgentApi.Definition[]>([]);
const editing = ref<AgentApi.Definition | null>(null);
const modelOptions = ref<SelectOption[]>([]);
const toolOptions = ref<SelectOption[]>([]);

const isCreate = computed(() => !editing.value);
const modalTitle = computed(() =>
  isCreate.value ? '新增 Agent' : '编辑 Agent 定义',
);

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
    componentProps: {
      placeholder: '小写字母开头，例如 hr',
    },
    fieldName: 'key',
    help: '发布后不可修改；运行时与 trace 都用它',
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
      optionFilterProp: 'label',
      options: [],
      placeholder: '从模型管理选择',
      showSearch: true,
    },
    fieldName: 'model',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '主模型',
    rules: 'selectRequired',
  },
  {
    component: 'Select',
    componentProps: {
      allowClear: true,
      optionFilterProp: 'label',
      options: [],
      placeholder: '可留空',
      showSearch: true,
    },
    fieldName: 'fallbackModel',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '兜底模型',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: 'all / role:admin,role:ops / dept:xxx',
    },
    fieldName: 'permissionScope',
    help: '决定哪些角色或部门能在工作台路由到它',
    label: '可见范围',
    rules: 'required',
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
      placeholder: '逗号分隔，例如 请假,考勤,年假',
    },
    fieldName: 'routingKeywords',
    label: '路由关键词',
  },
  {
    component: 'Select',
    componentProps: {
      maxTagCount: 3,
      mode: 'multiple',
      optionFilterProp: 'label',
      options: [],
      placeholder: '从工具注册表选择',
      showSearch: true,
    },
    fieldName: 'tools',
    formItemClass: 'col-span-2 md:col-span-2',
    help: '只展示已注册工具；停用工具仍会显示，避免历史配置丢项',
    label: '工具白名单',
  },
  {
    component: 'Textarea',
    componentProps: { rows: 4 },
    fieldName: 'description',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '路由描述',
    help: '给路由模型看：什么问题应该找它',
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

const [Modal, modalApi] = useVbenModal<AgentApi.Definition | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as DefinitionFormValues;
    const payload = {
      description: values.description.trim(),
      fallbackModel: values.fallbackModel || null,
      maxSteps: values.maxSteps,
      model: values.model,
      name: values.name.trim(),
      permissionScope: values.permissionScope?.trim() || 'all',
      routingKeywords: splitList(values.routingKeywords ?? ''),
      systemPrompt: values.systemPrompt,
      timeoutMs: values.timeoutMs,
      tokenBudget: values.tokenBudget,
      tools: values.tools ?? [],
    };
    modalApi.lock();
    try {
      const current = editing.value;
      await (current
        ? updateDefinition(current.id, payload)
        : createDefinition({ ...payload, key: values.key.trim() }));
      message.success('已保存');
      modalApi.close();
      gridApi.query();
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    editing.value = data ?? null;

    const [models, tools] = await Promise.all([getModelList(), getToolList()]);
    modelOptions.value = models
      .filter((item) => !item.capabilities?.embedding)
      .map((item) => ({
        disabled: item.status !== 1,
        label: `${item.modelId}${item.status === 1 ? '' : ' · 停用'}`,
        value: item.key,
      }));
    toolOptions.value = tools.map((item) => ({
      disabled: !item.enabled,
      label: `${item.name}（${item.key}）${item.enabled ? '' : ' · 停用'}`,
      value: item.key,
    }));
    formApi.updateSchema([
      {
        componentProps: {
          disabled: Boolean(data),
        },
        fieldName: 'key',
      },
      {
        componentProps: {
          options: modelOptions.value,
        },
        fieldName: 'model',
      },
      {
        componentProps: {
          options: modelOptions.value,
        },
        fieldName: 'fallbackModel',
      },
      {
        componentProps: {
          options: toolOptions.value,
        },
        fieldName: 'tools',
      },
    ]);

    if (data) {
      formApi.setValues({
        description: data.description,
        fallbackModel: data.fallbackModel ?? undefined,
        key: data.key,
        maxSteps: data.maxSteps,
        model: data.model,
        name: data.name,
        permissionScope: data.permissionScope,
        routingKeywords: data.routingKeywords.join(','),
        systemPrompt: data.systemPrompt,
        timeoutMs: data.timeoutMs,
        tokenBudget: data.tokenBudget,
        tools: data.tools,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        description: '',
        fallbackModel: undefined,
        key: '',
        maxSteps: 5,
        model: '',
        name: '',
        permissionScope: 'all',
        routingKeywords: '',
        systemPrompt: '',
        timeoutMs: 90_000,
        tokenBudget: 8000,
        tools: [],
      });
    }
  },
});

function onCreate() {
  modalApi.setData(null).open();
}

function onEdit(row: AgentApi.Definition) {
  modalApi.setData(row).open();
}

async function onPublish(row: AgentApi.Definition) {
  await publishDefinition(row.id);
  message.success('已发布，工作台会立即把它加入路由候选');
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
              @click="onCreate"
            >
              <Plus class="size-5" />
              新增 Agent
            </Button>
            <Button
              v-access:code="'Agent:Definition:Edit'"
              :disabled="!rows.length"
              @click="onEdit(rows[0]!)"
            >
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

    <Modal class="w-[780px]" :title="modalTitle">
      <Form class="mx-4" />
    </Modal>
  </Page>
</template>
