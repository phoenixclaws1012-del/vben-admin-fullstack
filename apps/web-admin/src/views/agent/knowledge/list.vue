<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { onMounted, onUnmounted, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Modal, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getDeptList } from '#/api';
import {
  deleteKnowledge,
  getKnowledgeList,
  reindexKnowledge,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';

import { exportCsv } from '../shared/export-csv';
import {
  knowledgeExportColumns,
  knowledgeFormOptions,
  useKnowledgeColumns,
} from './data';
import { aclLabel, formatTime, statusMeta } from './model';
import KnowledgeDocumentDetail from './modules/knowledge-document-detail.vue';
import SearchKnowledge from './modules/search-knowledge.vue';
import UploadKnowledge from './modules/upload-knowledge.vue';

/**
 * 知识库管理。
 *
 * 文档只作为 `search_knowledge` 的资料源，不新增会话入口；
 * 上传后异步解析，pending/parsing 时列表轮询刷新。
 */
const rows = ref<AgentApi.KnowledgeDocument[]>([]);
/** 部门 ID → 名称：可见范围里存的是部门 ID，展示时换成可读名称 */
const deptNames = ref<Record<string, string>>({});

onMounted(async () => {
  const deptList = await getDeptList().catch(() => []);
  const map: Record<string, string> = {};
  const walk = (
    nodes: Array<{ children?: unknown[]; id: string; name: string }>,
  ) => {
    for (const node of nodes) {
      map[node.id] = node.name;
      if (Array.isArray(node.children)) {
        walk(node.children as typeof nodes);
      }
    }
  };
  walk(
    deptList as unknown as Array<{
      children?: unknown[];
      id: string;
      name: string;
    }>,
  );
  deptNames.value = map;
});
const refreshTimer = ref<null | ReturnType<typeof setTimeout>>(null);

/** 行内动作进行中的文档 ID，用于按钮 loading；null 表示空闲 */
const reindexingId = ref<null | string>(null);
const deletingId = ref<null | string>(null);

const [UploadModal, uploadModalApi] = useVbenModal({
  connectedComponent: UploadKnowledge,
  destroyOnClose: true,
});

const detailRef = ref<InstanceType<typeof KnowledgeDocumentDetail>>();

const [SearchModal, searchModalApi] = useVbenModal({
  connectedComponent: SearchKnowledge,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: knowledgeFormOptions,
  gridOptions: {
    columns: useKnowledgeColumns(),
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
    knowledgeExportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}

function openDetail(row: AgentApi.KnowledgeDocument) {
  detailRef.value?.show(row);
}

function onReindex(row: AgentApi.KnowledgeDocument) {
  const modal = Modal.confirm({
    title: '重建索引',
    content: `将重新解析「${row.title}」并替换现有切片，期间检索可能短暂不可用。`,
    okButtonProps: { loading: false },
    async onOk() {
      reindexingId.value = row.id;
      modal.update({ okButtonProps: { loading: true } });
      try {
        await reindexKnowledge(row.id);
        message.success('已加入重建队列');
        await gridApi.query();
      } catch {
        // 拦截器已展示后端真实原因；失败不刷新列表
      } finally {
        reindexingId.value = null;
        modal.update({ okButtonProps: { loading: false } });
      }
    },
  });
}

function onDelete(row: AgentApi.KnowledgeDocument) {
  const modal = Modal.confirm({
    title: '删除文档',
    content: `删除后「${row.title}」不再参与检索；原始文件仍可在文件管理中处理。`,
    okButtonProps: { danger: true, loading: false },
    async onOk() {
      deletingId.value = row.id;
      modal.update({ okButtonProps: { danger: true, loading: true } });
      try {
        await deleteKnowledge(row.id);
        message.success('已删除');
        await gridApi.query();
      } catch {
        // 拦截器已展示后端真实原因；失败不刷新列表
      } finally {
        deletingId.value = null;
        modal.update({ okButtonProps: { danger: true, loading: false } });
      }
    },
  });
}
</script>

<template>
  <Page auto-content-height>
    <UploadModal @success="gridApi.query()" />
    <SearchModal />
    <KnowledgeDocumentDetail ref="detailRef" />
    <Grid table-title="知识库">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Knowledge:Upload'"
              type="primary"
              @click="onUpload"
            >
              <Plus class="size-4" />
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
          class="text-left text-primary hover:underline"
          type="button"
          @click="openDetail(row)"
        >
          {{ row.title }}
        </button>
      </template>

      <template #status="{ row }">
        <Tag :color="statusMeta(row.status).tag">
          {{ statusMeta(row.status).label }}
        </Tag>
      </template>

      <template #lastError="{ row }">
        <button
          v-if="row.status === 'failed' && row.lastError"
          class="block max-w-56 truncate text-left text-destructive hover:underline"
          type="button"
          @click="openDetail(row)"
        >
          {{ row.lastError }}
        </button>
        <span v-else class="text-muted-foreground">—</span>
      </template>

      <template #aclScope="{ row }">
        <span>{{ aclLabel(row.aclScope, deptNames) }}</span>
      </template>

      <template #updatedAt="{ row }">
        <span>{{ formatTime(row.updatedAt) }}</span>
      </template>

      <template #action="{ row }">
        <Button size="small" type="link" @click="openDetail(row)">
          详情
        </Button>
        <Button
          v-access:code="'Agent:Knowledge:Reindex'"
          :disabled="row.status === 'parsing' || reindexingId === row.id"
          :loading="reindexingId === row.id"
          size="small"
          type="link"
          @click="onReindex(row)"
        >
          重建
        </Button>
        <Button
          v-access:code="'Agent:Knowledge:Delete'"
          danger
          :loading="deletingId === row.id"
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
