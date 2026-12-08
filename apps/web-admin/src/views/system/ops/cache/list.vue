<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemCacheApi } from '#/api';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, Modal, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { clearCache, getCacheGroups } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import { cacheGroupLabel, useCacheColumns } from './data';

const totalKeys = ref(0);
const scannedAt = ref('');

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: useCacheColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => {
          const result = await getCacheGroups();
          totalKeys.value = result.totalKeys;
          scannedAt.value = result.scannedAt;
          return { items: result.groups, total: result.groups.length };
        },
      },
    },
    rowConfig: {
      keyField: 'key',
    },
    toolbarConfig: {
      custom: false,
      export: false,
      refresh: true,
      search: false,
      zoom: false,
    },
  } as VxeTableGridOptions<SystemCacheApi.CacheGroup>,
});

function refreshGrid() {
  gridApi.query();
}

function onClear(row: SystemCacheApi.CacheGroup) {
  Modal.confirm({
    content: $t('system.cache.clearConfirm', [
      cacheGroupLabel(row.key),
      row.count,
    ]),
    okButtonProps: { danger: true },
    onOk: async () => {
      const result = await clearCache(row.key);
      message.success(
        $t('system.cache.clearSuccess', [
          cacheGroupLabel(row.key),
          result.cleared,
        ]),
      );
      refreshGrid();
    },
    title: $t('system.cache.clear'),
  });
}
</script>

<template>
  <Page auto-content-height>
    <Grid
      :table-title="$t('system.cache.summary', [totalKeys, scannedAt || '-'])"
    >
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button @click="refreshGrid">
              {{ $t('system.cache.refresh') }}
            </Button>
          </template>
        </TableToolbar>
      </template>

      <template #group="{ row }">
        <span class="font-medium">{{ cacheGroupLabel(row.key) }}</span>
      </template>

      <template #clearable="{ row }">
        <Tag :color="row.clearable ? 'green' : 'default'">
          {{
            row.clearable
              ? $t('system.cache.clearableYes')
              : $t('system.cache.clearableNo')
          }}
        </Tag>
      </template>

      <template #samples="{ row }">
        <span
          class="line-clamp-2 text-xs text-gray-500"
          :title="row.samples.join('，')"
        >
          {{ row.samples.join('，') || '-' }}
        </span>
      </template>

      <template #action="{ row }">
        <Button
          v-access:code="'System:Cache:Clear'"
          :disabled="!row.clearable"
          :title="row.clearable ? '' : $t('system.cache.protectedTip')"
          danger
          size="small"
          type="link"
          @click="onClear(row)"
        >
          {{ $t('system.cache.clear') }}
        </Button>
      </template>
    </Grid>
  </Page>
</template>
