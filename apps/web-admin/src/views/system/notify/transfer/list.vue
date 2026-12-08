<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemTransferApi } from '#/api';

import { onMounted, onUnmounted } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  downloadTransferError,
  downloadTransferFile,
  getTransferList,
} from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

import {
  kindLabel,
  moduleLabel,
  statusLabel,
  useTransferColumns,
  useTransferGridFormSchema,
} from './data';
import ErrorDetail from './modules/error-detail.vue';

const [ErrorModal, errorModalApi] = useVbenModal({
  connectedComponent: ErrorDetail,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useTransferGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useTransferColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getTransferList({
            page: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
          });
        },
      },
    },
    rowConfig: {
      keyField: 'id',
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<SystemTransferApi.TransferTaskItem>,
});

function refreshGrid() {
  gridApi.query();
}

function statusColor(status: string) {
  if (status === 'success') return 'green';
  if (status === 'partial') return 'orange';
  if (status === 'pending' || status === 'running') return 'blue';
  return 'red';
}

function kindColor(kind: string) {
  return kind === 'import' ? 'blue' : 'purple';
}

async function onDownloadError(row: SystemTransferApi.TransferTaskItem) {
  const blob = await downloadTransferError(row.id);
  downloadBlob(blob, `${row.fileName.replace(/\.[^.]+$/, '')}-errors.csv`);
  message.success($t('system.transfer.downloadErrorFile'));
}

function onErrorDetail(row: SystemTransferApi.TransferTaskItem) {
  errorModalApi.setData({ onRetried: refreshGrid, task: row }).open();
}

async function onDownloadFile(row: SystemTransferApi.TransferTaskItem) {
  const blob = await downloadTransferFile(row.id);
  downloadBlob(blob, row.fileName);
  message.success($t('system.transfer.downloadFile'));
}

let pollTimer: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  pollTimer = setInterval(() => {
    gridApi.query();
  }, 4000);
});

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<template>
  <Page auto-content-height>
    <Grid :table-title="$t('system.transfer.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button @click="refreshGrid">
              {{ $t('system.transfer.refresh') }}
            </Button>
          </template>
        </TableToolbar>
      </template>

      <template #kind="{ row }">
        <Tag :color="kindColor(row.kind)">{{ kindLabel(row.kind) }}</Tag>
      </template>

      <template #module="{ row }">
        <Tag color="blue">{{ moduleLabel(row.module) }}</Tag>
      </template>

      <template #status="{ row }">
        <Tag :color="statusColor(row.status)">
          {{ statusLabel(row.status) }}
        </Tag>
      </template>

      <template #action="{ row }">
        <Button
          v-if="row.hasFile"
          size="small"
          type="link"
          @click="onDownloadFile(row)"
        >
          {{ $t('system.transfer.downloadFile') }}
        </Button>
        <Button
          v-else-if="row.canRetry"
          size="small"
          type="link"
          @click="onErrorDetail(row)"
        >
          {{ $t('system.transfer.errorDetail') }}
        </Button>
        <Button
          v-else-if="row.failed > 0"
          size="small"
          type="link"
          @click="onDownloadError(row)"
        >
          {{ $t('system.transfer.downloadErrorFile') }}
        </Button>
        <span
          v-else-if="row.status === 'pending' || row.status === 'running'"
          class="text-xs text-muted-foreground"
        >
          {{
            row.status === 'pending'
              ? $t('system.transfer.statusPending')
              : $t('system.transfer.statusRunning')
          }}
        </span>
        <span v-else class="text-xs text-muted-foreground">
          {{ $t('system.transfer.noFile') }}
        </span>
      </template>
    </Grid>
    <ErrorModal />
  </Page>
</template>
