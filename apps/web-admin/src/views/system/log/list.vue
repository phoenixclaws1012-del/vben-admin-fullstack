<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { Recordable } from '@vben/types';

import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { SystemLogApi } from '#/api';

import { ref } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';

import { Button, Modal, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { clearLogs, exportLogs, getLogList } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { createDateRangeCodec } from '#/utils/date-range-codec';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

import {
  getActionLabel,
  getModuleLabel,
  useColumns,
  useGridFormSchema,
} from './data';
import ArchiveLog from './modules/archive-log.vue';
import Detail from './modules/detail.vue';
import LoginLog from './modules/login-log.vue';

interface LogSearchFormValues extends Record<string, unknown> {
  createTime?: [Dayjs, Dayjs];
}

const searchCodec = createDateRangeCodec<LogSearchFormValues>()({
  endField: 'endTime',
  rangeField: 'createTime',
  startField: 'startTime',
  withTime: true,
});

type LogSearchSubmitValues = ReturnType<typeof searchCodec.encode>;

const ACTION_COLORS: Recordable<string> = {
  clear: 'warning',
  create: 'success',
  delete: 'error',
  update: 'processing',
};

const [DetailDrawer, detailDrawerApi] = useVbenDrawer({
  connectedComponent: Detail,
  destroyOnClose: true,
});

const [LoginLogDrawer, loginLogDrawerApi] = useVbenDrawer({
  connectedComponent: LoginLog,
  destroyOnClose: true,
});

const [ArchiveLogDrawer, archiveLogDrawerApi] = useVbenDrawer({
  connectedComponent: ArchiveLog,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    codec: searchCodec,
    schema: useGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues: LogSearchSubmitValues) => {
          return await getLogList({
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
  } as VxeTableGridOptions<SystemLogApi.OperationLog>,
});

function onActionClick({
  code,
  row,
}: OnActionClickParams<SystemLogApi.OperationLog>) {
  if (code === 'detail') {
    detailDrawerApi.setData(row).open();
  }
}

function onClear() {
  Modal.confirm({
    content: $t('system.log.clearConfirm'),
    okButtonProps: { danger: true },
    onOk: async () => {
      await clearLogs();
      message.success($t('system.log.clearSuccess'));
      gridApi.query();
    },
    title: $t('system.log.clear'),
  });
}

const exporting = ref(false);

/** 按当前筛选条件导出操作日志 CSV */
async function onExport() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const values = await gridApi.formApi.getValues();
    const params = searchCodec.encode(values as LogSearchFormValues);
    const blob = await exportLogs(params);
    downloadBlob(blob, `operation-logs-${Date.now()}.csv`);
    message.success($t('system.log.exportSuccess'));
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <Page auto-content-height>
    <DetailDrawer />
    <LoginLogDrawer />
    <ArchiveLogDrawer />
    <Grid :table-title="$t('system.log.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'System:Log:List'"
              @click="loginLogDrawerApi.open()"
            >
              {{ $t('system.log.loginTitle') }}
            </Button>
            <Button
              v-access:code="'System:Log:List'"
              @click="archiveLogDrawerApi.open()"
            >
              {{ $t('system.log.archiveTitle') }}
            </Button>
            <Button v-access:code="'System:Log:Delete'" danger @click="onClear">
              {{ $t('system.log.clear') }}
            </Button>
          </template>
          <template #icons>
            <VxeButton
              v-access:code="'System:Log:List'"
              circle
              icon="vxe-icon-download"
              :loading="exporting"
              :title="$t('system.log.export')"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #module="{ row }">
        <Tag color="blue">{{ getModuleLabel(row.module) }}</Tag>
      </template>
      <template #action="{ row }">
        <Tag :color="ACTION_COLORS[row.action] ?? 'default'">
          {{ getActionLabel(row.action) }}
        </Tag>
      </template>
      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'success' : 'error'">
          {{
            row.status === 1 ? $t('system.log.success') : $t('system.log.fail')
          }}
        </Tag>
      </template>
      <template #duration="{ row }">{{ row.durationMs }} ms</template>
    </Grid>
  </Page>
</template>
