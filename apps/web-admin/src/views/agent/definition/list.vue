<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, reactive, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Input, InputNumber, message, Modal, Tag } from 'antdv-next';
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
const rows = ref<AgentApi.Definition[]>([]);
const editing = ref<AgentApi.Definition | null>(null);
const saving = ref(false);
const modalOpen = computed(() => !!editing.value);
const form = reactive({
  description: '',
  fallbackModel: '',
  maxSteps: 5,
  model: '',
  name: '',
  routingKeywords: '',
  systemPrompt: '',
  timeoutMs: 30_000,
  tokenBudget: 8000,
  tools: '',
});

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

function onExport() {
  exportCsv(
    'agent-definitions',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}

function onEdit(row: AgentApi.Definition) {
  editing.value = row;
  Object.assign(form, {
    description: row.description,
    fallbackModel: row.fallbackModel ?? '',
    maxSteps: row.maxSteps,
    model: row.model,
    name: row.name,
    routingKeywords: row.routingKeywords.join(','),
    systemPrompt: row.systemPrompt,
    timeoutMs: row.timeoutMs,
    tokenBudget: row.tokenBudget,
    tools: row.tools.join(','),
  });
}

async function onSave() {
  if (!editing.value) return;
  saving.value = true;
  try {
    await updateDefinition(editing.value.id, {
      description: form.description,
      fallbackModel: form.fallbackModel || null,
      maxSteps: form.maxSteps,
      model: form.model,
      name: form.name,
      routingKeywords: splitList(form.routingKeywords),
      systemPrompt: form.systemPrompt,
      timeoutMs: form.timeoutMs,
      tokenBudget: form.tokenBudget,
      tools: splitList(form.tools),
    });
    message.success('已保存');
    editing.value = null;
    gridApi.query();
  } finally {
    saving.value = false;
  }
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
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="Agent 定义">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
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
        <Button size="small" type="link" @click="onEdit(row)">编辑</Button>
        <Button
          v-if="row.status !== 'published'"
          size="small"
          type="link"
          @click="onPublish(row)"
        >
          发布
        </Button>
      </template>
    </Grid>

    <Modal
      v-model:open="modalOpen"
      :confirm-loading="saving"
      title="编辑 Agent 定义"
      width="720px"
      @ok="onSave"
    >
      <div class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">名称</span>
            <Input v-model:value="form.name" />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">主模型 key</span>
            <Input v-model:value="form.model" />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">兜底模型 key</span>
            <Input v-model:value="form.fallbackModel" />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">可见范围</span>
            <Input :value="editing?.permissionScope" disabled />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">步数上限</span>
            <InputNumber
              v-model:value="form.maxSteps"
              class="w-full"
              :max="10"
              :min="1"
            />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">超时（毫秒）</span>
            <InputNumber
              v-model:value="form.timeoutMs"
              class="w-full"
              :max="120_000"
              :min="1000"
            />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">上下文预算（token）</span>
            <InputNumber
              v-model:value="form.tokenBudget"
              class="w-full"
              :max="16_000"
              :min="2000"
            />
          </label>
          <label class="space-y-1 text-sm">
            <span class="text-gray-500">路由关键词（逗号分隔）</span>
            <Input v-model:value="form.routingKeywords" />
          </label>
        </div>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">工具白名单（逗号分隔）</span>
          <Input v-model:value="form.tools" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">描述</span>
          <Input v-model:value="form.description" />
        </label>
        <label class="space-y-1 text-sm">
          <span class="text-gray-500">系统提示词</span>
          <Input.TextArea v-model:value="form.systemPrompt" :rows="10" />
        </label>
      </div>
    </Modal>
  </Page>
</template>
