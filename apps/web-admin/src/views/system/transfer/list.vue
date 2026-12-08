<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemTransferApi } from '#/api';

import { Page } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { downloadTransferError, getTransferList } from '#/api';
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
          v-if="row.hasErrorFile"
          size="small"
          type="link"
          @click="onDownloadError(row)"
        >
          {{ $t('system.transfer.downloadErrorFile') }}
        </Button>
        <span v-else class="text-xs text-muted-foreground">
          {{ $t('system.transfer.noErrorFile') }}
        </span>
      </template>
    </Grid>
  </Page>
</template>
