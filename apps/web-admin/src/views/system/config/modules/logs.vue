<script setup lang="ts">
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemConfigApi } from '#/api';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getConfigLogs } from '#/api';
import { $t } from '#/locales';

const currentConfig = ref<SystemConfigApi.Config>();

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      {
        field: 'createTime',
        title: $t('system.config.logTime'),
        width: 170,
      },
      {
        field: 'action',
        slots: { default: 'action' },
        title: $t('system.config.logAction'),
        width: 90,
      },
      {
        field: 'oldValue',
        minWidth: 160,
        showOverflow: 'tooltip',
        title: $t('system.config.oldValue'),
      },
      {
        field: 'newValue',
        minWidth: 160,
        showOverflow: 'tooltip',
        title: $t('system.config.newValue'),
      },
      {
        field: 'operatorName',
        title: $t('system.config.operator'),
        width: 110,
      },
      {
        field: 'ip',
        title: $t('system.config.logIp'),
        width: 130,
      },
    ],
    height: 420,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          return await getConfigLogs(currentConfig.value?.id ?? '', {
            page: page.currentPage,
            pageSize: page.pageSize,
          });
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: { refresh: true, zoom: true },
  } as VxeTableGridOptions<SystemConfigApi.ConfigLogItem>,
});

function actionColor(action: string) {
  if (action === 'create') return 'green';
  if (action === 'delete') return 'red';
  return 'blue';
}

function actionLabel(action: string) {
  if (action === 'create') return $t('system.config.actionCreate');
  if (action === 'delete') return $t('system.config.actionDelete');
  return $t('system.config.actionUpdate');
}

const [Modal, modalApi] = useVbenModal({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    currentConfig.value = modalApi.getData() as SystemConfigApi.Config;
    gridApi.query();
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal
    :title="$t('system.config.logsTitle', [currentConfig?.configKey ?? ''])"
    class="w-[900px]"
  >
    <Grid>
      <template #action="{ row }">
        <Tag :color="actionColor(row.action)">
          {{ actionLabel(row.action) }}
        </Tag>
      </template>
    </Grid>
  </Modal>
</template>
