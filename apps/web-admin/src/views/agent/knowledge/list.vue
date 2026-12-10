<script lang="ts" setup>
import type { VbenFormProps } from '@vben/common-ui';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { onUnmounted, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';

import { Button, Modal, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteKnowledge,
  getKnowledgeList,
  reindexKnowledge,
} from '#/api/agent';
import DocumentPreview from '#/components/document-preview.vue';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';

import { exportCsv } from '../shared/export-csv';
import SearchKnowledge from './modules/search-knowledge.vue';
import UploadKnowledge from './modules/upload-knowledge.vue';

/**
 * 知识库管理。
 *
 * 文档只作为 `search_knowledge` 的资料源，不新增会话入口；
 * 上传后异步解析，pending/parsing 时列表轮询刷新。
 */
const rows = ref<AgentApi.KnowledgeDocument[]>([]);
const refreshTimer = ref<null | ReturnType<typeof setTimeout>>(null);

const [UploadModal, uploadModalApi] = useVbenModal({
  connectedComponent: UploadKnowledge,
  destroyOnClose: true,
});

const previewRef = ref<InstanceType<typeof DocumentPreview>>();

const [SearchModal, searchModalApi] = useVbenModal({
  connectedComponent: SearchKnowledge,
  destroyOnClose: true,
});

const statusOptions = [
  { label: '待解析', value: 'pending' },
  { label: '解析中', value: 'parsing' },
  { label: '已就绪', value: 'ready' },
  { label: '失败', value: 'failed' },
];

const statusLabels: Record<string, string> = {
  failed: '失败',
  parsing: '解析中',
  pending: '待解析',
  ready: '已就绪',
};

const statusColors: Record<string, string> = {
  failed: 'red',
  parsing: 'processing',
  pending: 'default',
  ready: 'green',
};

const formOptions: VbenFormProps = {
  schema: [
    {
      component: 'Input',
      componentProps: { placeholder: '按标题搜索' },
      fieldName: 'keyword',
      label: '标题',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: statusOptions,
        placeholder: '全部状态',
      },
      fieldName: 'status',
      label: '状态',
    },
  ] as VbenFormSchema[],
  submitOnChange: true,
};

const columns = [
  {
    field: 'title',
    minWidth: 220,
    slots: { default: 'title' },
    title: '文档',
  },
  {
    field: 'status',
    slots: { default: 'status' },
    title: '状态',
    width: 100,
  },
  { field: 'version', title: '版本', width: 70 },
  { field: 'chunkCount', title: '切片', width: 70 },
  {
    field: 'aclScope',
    slots: { default: 'aclScope' },
    title: '可见范围',
    width: 160,
  },
  {
    field: 'updatedAt',
    slots: { default: 'updatedAt' },
    title: '更新时间',
    width: 170,
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 130,
  },
];

const exportColumns = columns
  .filter((item) => item.field !== 'action')
  .map((item) => ({ key: item.field, title: item.title }));

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions,
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          const result = await getKnowledgeList({
            keyword: formValues.keyword,
            page: page.currentPage,
            pageSize: page.pageSize,
            status: formValues.status,
          });
          rows.value = result.items;
          scheduleRefresh(result.items);
          return result;
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.KnowledgeDocument>,
});

/** 有文档在解析时轮询，ready/failed 后停止 */
function scheduleRefresh(items: AgentApi.KnowledgeDocument[]) {
  if (refreshTimer.value) {
    clearTimeout(refreshTimer.value);
    refreshTimer.value = null;
  }
  if (!items.some((item) => ['parsing', 'pending'].includes(item.status))) {
    return;
  }
  refreshTimer.value = setTimeout(() => {
    refreshTimer.value = null;
    gridApi.query();
  }, 3000);
}

onUnmounted(() => {
  if (refreshTimer.value) clearTimeout(refreshTimer.value);
});

function onUpload() {
  uploadModalApi.setData(null).open();
}

function onExport() {
  exportCsv(
    'agent-knowledge',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}

function onReindex(row: AgentApi.KnowledgeDocument) {
  Modal.confirm({
    async onOk() {
      await reindexKnowledge(row.id);
      message.success('已加入重建队列');
      gridApi.query();
    },
    content: `将重新解析「${row.title}」并替换现有切片，期间检索可能短暂不可用。`,
    title: '重建索引',
  });
}

function onDelete(row: AgentApi.KnowledgeDocument) {
  Modal.confirm({
    async onOk() {
      await deleteKnowledge(row.id);
      message.success('已删除');
      gridApi.query();
    },
    content: `删除后「${row.title}」不再参与检索；原始文件仍可在文件管理中处理。`,
    okButtonProps: { danger: true },
    title: '删除文档',
  });
}

function formatTime(value: string) {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

// 在抽屉里看切片内容，不再跳出后台去打开上传目录里的裸文件
function openFile(row: AgentApi.KnowledgeDocument) {
  previewRef.value?.show(row.id);
}

function aclItemLabel(item: string) {
  if (item.startsWith('dept:')) return `部门 ${item.slice(5)}`;
  if (item.startsWith('role:')) return `角色 ${item.slice(5)}`;
  return item;
}

function aclLabel(scope: string) {
  if (scope === 'all') return '公开';
  return scope
    .split(',')
    .map((item) => aclItemLabel(item))
    .join('、');
}
</script>

<template>
  <Page auto-content-height>
    <UploadModal @success="gridApi.query()" />
    <SearchModal />
    <DocumentPreview ref="previewRef" />
    <Grid table-title="知识库">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Knowledge:Upload'"
              type="primary"
              @click="onUpload"
            >
              上传文档
            </Button>
          </template>
          <template #icons>
            <VxeButton
              v-access:code="'Agent:Knowledge:Search'"
              circle
              icon="vxe-icon-search"
              title="检索测试"
              @click="searchModalApi.open()"
            />
            <VxeButton
              circle
              icon="vxe-icon-download"
              title="导出 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>

      <template #title="{ row }">
        <button
          class="text-left text-blue-600 hover:underline"
          type="button"
          @click="openFile(row)"
        >
          {{ row.title }}
        </button>
      </template>

      <template #status="{ row }">
        <Tag :color="statusColors[row.status] ?? 'default'">
          {{ statusLabels[row.status] ?? row.status }}
        </Tag>
        <span
          v-if="row.status === 'failed' && row.lastError"
          class="ml-1 cursor-help text-red-500"
          :title="row.lastError"
        >
          ?
        </span>
      </template>

      <template #aclScope="{ row }">
        <span>{{ aclLabel(row.aclScope) }}</span>
      </template>

      <template #updatedAt="{ row }">
        <span>{{ formatTime(row.updatedAt) }}</span>
      </template>

      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Knowledge:Reindex'"
          :disabled="row.status === 'parsing'"
          size="small"
          type="link"
          @click="onReindex(row)"
        >
          重建
        </Button>
        <Button
          v-access:code="'Agent:Knowledge:Delete'"
          danger
          size="small"
          type="link"
          @click="onDelete(row)"
        >
          删除
        </Button>
      </template>
    </Grid>
  </Page>
</template>
