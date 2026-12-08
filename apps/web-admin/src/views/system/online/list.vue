<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemOnlineApi } from '#/api';

import { Page } from '@vben/common-ui';

import { Button, Modal } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { forceLogout, getOnlineList } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import { useOnlineColumns, useOnlineGridFormSchema } from './data';

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useOnlineGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useOnlineColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getOnlineList({
            page: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
          });
        },
      },
    },
    rowConfig: {
      keyField: 'sid',
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<SystemOnlineApi.OnlineSession>,
});

function refreshGrid() {
  gridApi.query();
}

function onForceLogout(row: SystemOnlineApi.OnlineSession) {
  Modal.confirm({
    content: $t('system.online.forceLogoutConfirm', [row.username, row.ip]),
    okButtonProps: { danger: true },
    onOk: async () => {
      await forceLogout(row.sid);
      message.success($t('system.online.forceLogoutSuccess', [row.username]));
      refreshGrid();
    },
    title: $t('system.online.forceLogout'),
  });
}
</script>

<template>
  <Page auto-content-height>
    <Grid :table-title="$t('system.online.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button @click="refreshGrid">
              {{ $t('system.online.refresh') }}
            </Button>
          </template>
        </TableToolbar>
      </template>

      <template #action="{ row }">
        <Button
          v-access:code="'System:Online:ForceLogout'"
          danger
          size="small"
          type="link"
          @click="onForceLogout(row)"
        >
          {{ $t('system.online.forceLogout') }}
        </Button>
      </template>
    </Grid>
  </Page>
</template>
