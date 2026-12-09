<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemUserApi } from '#/api';

import { computed, nextTick, ref } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { exportUserHistory, getUserHistory } from '#/api';
import { $t } from '#/locales';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

import { getActionLabel, getModuleLabel } from '../../../ops/log/data';

const user = ref<SystemUserApi.SystemUser>();
const exporting = ref(false);

const title = computed(() =>
  user.value
    ? `${$t('system.user.history')} · ${user.value.name}`
    : $t('system.user.history'),
);

const [Drawer, drawerApi] = useVbenDrawer<SystemUserApi.SystemUser>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    user.value = drawerApi.getData();
    await nextTick();
    gridApi.query();
  },
});

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      {
        field: 'createTime',
        title: $t('system.log.createTime'),
        width: 175,
      },
      {
        field: 'username',
        title: $t('system.log.username'),
        width: 120,
      },
      {
        field: 'module',
        slots: { default: 'module' },
        title: $t('system.log.module'),
        width: 110,
      },
      {
        field: 'action',
        slots: { default: 'action' },
        title: $t('system.log.action'),
        width: 80,
      },
      {
        field: 'status',
        slots: { default: 'status' },
        title: $t('system.log.status'),
        width: 80,
      },
      {
        field: 'path',
        minWidth: 180,
        showOverflow: 'tooltip',
        title: $t('system.log.path'),
      },
      {
        field: 'errorMessage',
        minWidth: 180,
        showOverflow: 'tooltip',
        title: $t('system.log.errorMessage'),
      },
    ],
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          if (!user.value) {
            return { items: [], total: 0 };
          }
          return await getUserHistory(user.value.id, {
            page: page.currentPage,
            pageSize: page.pageSize,
          });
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
  } as VxeTableGridOptions<SystemUserApi.UserHistoryItem>,
});

async function onExport() {
  if (!user.value) return;
  exporting.value = true;
  try {
    const blob = await exportUserHistory(user.value.id);
    downloadBlob(
      blob,
      `用户操作历史-${user.value.name || user.value.username}.csv`,
    );
  } catch {
    message.error($t('system.user.historyExportFail'));
  } finally {
    exporting.value = false;
  }
}

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="title" class="w-[1080px] max-w-[94vw]">
    <Page auto-content-height>
      <div class="mb-2 flex justify-end">
        <Button :loading="exporting" @click="onExport">
          {{ $t('system.user.historyExport') }}
        </Button>
      </div>
      <Grid :table-title="$t('system.user.history')">
        <template #module="{ row }">
          {{ getModuleLabel(row.module) }}
        </template>
        <template #action="{ row }">
          {{ getActionLabel(row.action) }}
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
