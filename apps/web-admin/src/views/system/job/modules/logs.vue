<script setup lang="ts">
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemJobApi } from '#/api';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getJobLogs } from '#/api';
import { $t } from '#/locales';

const currentJob = ref<SystemJobApi.JobItem>();

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      {
        field: 'createTime',
        title: $t('system.job.logTime'),
        width: 170,
      },
      {
        field: 'trigger',
        slots: { default: 'trigger' },
        title: $t('system.job.logTrigger'),
        width: 100,
      },
      {
        field: 'status',
        slots: { default: 'status' },
        title: $t('system.job.logStatus'),
        width: 90,
      },
      {
        field: 'attempt',
        title: $t('system.job.logAttempt'),
        width: 80,
      },
      {
        field: 'durationMs',
        title: $t('system.job.logDuration'),
        width: 110,
      },
      {
        field: 'workerId',
        minWidth: 180,
        showOverflow: 'tooltip',
        title: $t('system.job.logWorker'),
      },
      {
        field: 'message',
        minWidth: 260,
        showOverflow: 'tooltip',
        title: $t('system.job.logMessage'),
      },
    ],
    height: 420,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          return await getJobLogs({
            jobId: currentJob.value?.id,
            page: page.currentPage,
            pageSize: page.pageSize,
          });
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: { refresh: true, zoom: true },
  } as VxeTableGridOptions<SystemJobApi.JobLogItem>,
});

const [Modal, modalApi] = useVbenModal({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    currentJob.value = modalApi.getData() as SystemJobApi.JobItem;
    gridApi.query();
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal
    :title="$t('system.job.logsTitle', [currentJob?.name ?? ''])"
    class="w-[900px]"
  >
    <Grid>
      <template #trigger="{ row }">
        <Tag :color="row.trigger === 'manual' ? 'blue' : 'default'">
          {{
            row.trigger === 'manual'
              ? $t('system.job.triggerManual')
              : $t('system.job.triggerCron')
          }}
        </Tag>
      </template>
      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'green' : 'red'">
          {{
            row.status === 1
              ? $t('system.job.runSuccess')
              : $t('system.job.runFailed')
          }}
        </Tag>
      </template>
    </Grid>
  </Modal>
</template>
