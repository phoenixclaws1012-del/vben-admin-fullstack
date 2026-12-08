<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemLogApi } from '#/api';

import { ref } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';

import { Button, Modal, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { clearLoginLogs, exportLoginLogs, getLoginLogs } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { createDateRangeCodec } from '#/utils/date-range-codec';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

interface LoginSearchFormValues extends Record<string, unknown> {
  loginTime?: [Dayjs, Dayjs];
}

const searchCodec = createDateRangeCodec<LoginSearchFormValues>()({
  endField: 'endTime',
  rangeField: 'loginTime',
  startField: 'startTime',
  withTime: true,
});

type LoginSearchSubmitValues = ReturnType<typeof searchCodec.encode>;

function useFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.log.username'),
    },
    {
      component: 'Input',
      fieldName: 'ip',
      label: $t('system.log.ip'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: $t('system.log.success'), value: '1' },
          { label: $t('system.log.fail'), value: '0' },
        ],
      },
      fieldName: 'status',
      label: $t('system.log.status'),
    },
    {
      component: 'RangePicker',
      componentProps: { class: 'w-full', showTime: true },
      fieldName: 'loginTime',
      label: $t('system.log.loginTime'),
    },
  ];
}

const [Drawer, drawerApi] = useVbenDrawer({
  class: 'w-[1100px] max-w-[94vw]',
  onOpenChange(isOpen) {
    if (isOpen) gridApi.query();
  },
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    codec: searchCodec,
    schema: useFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: [
      {
        field: 'loginTime',
        title: $t('system.log.loginTime'),
        width: 180,
      },
      {
        field: 'username',
        title: $t('system.log.username'),
        width: 130,
      },
      {
        field: 'name',
        title: $t('system.log.name'),
        width: 110,
      },
      {
        field: 'status',
        slots: { default: 'status' },
        title: $t('system.log.status'),
        width: 90,
      },
      {
        field: 'ip',
        title: $t('system.log.ip'),
        width: 130,
      },
      {
        field: 'ipLocation',
        showOverflow: 'tooltip',
        title: $t('system.log.ipLocation'),
        width: 150,
      },
      {
        field: 'browser',
        title: $t('system.log.browser'),
        width: 100,
      },
      {
        field: 'os',
        title: $t('system.log.os'),
        width: 110,
      },
      {
        field: 'message',
        minWidth: 200,
        showOverflow: 'tooltip',
        title: $t('system.log.message'),
      },
    ],
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues: LoginSearchSubmitValues) => {
          return await getLoginLogs({
            page: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
          });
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
  } as VxeTableGridOptions<SystemLogApi.LoginLog>,
});

function onClear() {
  Modal.confirm({
    content: $t('system.log.loginClearConfirm'),
    okButtonProps: { danger: true },
    onOk: async () => {
      await clearLoginLogs();
      message.success($t('system.log.clearSuccess'));
      gridApi.query();
    },
    title: $t('system.log.loginClear'),
  });
}

const exporting = ref(false);

/** 按当前筛选条件导出登录日志 CSV */
async function onExport() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const values = await gridApi.formApi.getValues();
    const params = searchCodec.encode(values as LoginSearchFormValues);
    const blob = await exportLoginLogs(params);
    downloadBlob(blob, `login-logs-${Date.now()}.csv`);
    message.success($t('system.log.exportSuccess'));
  } finally {
    exporting.value = false;
  }
}

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="$t('system.log.loginTitle')">
    <Page auto-content-height>
      <Grid :table-title="$t('system.log.loginTitle')">
        <template #toolbar-tools>
          <TableToolbar>
            <template #buttons>
              <Button
                v-access:code="'System:Log:Delete'"
                danger
                @click="onClear"
              >
                {{ $t('system.log.loginClear') }}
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
        <template #status="{ row }">
          <Tag :color="row.status === 1 ? 'success' : 'error'">
            {{
              row.status === 1
                ? $t('system.log.success')
                : $t('system.log.fail')
            }}
          </Tag>
        </template>
      </Grid>
    </Page>
  </Drawer>
</template>
