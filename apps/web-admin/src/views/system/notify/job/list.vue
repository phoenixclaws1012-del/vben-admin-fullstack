<script setup lang="ts">
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemJobApi } from '#/api';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Modal, Tag } from 'antdv-next';

import { useVbenVxeGrid, VbenTableAction } from '#/adapter/vxe-table';
import { deleteJob, getJobList, runJob, setJobStatus } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import { useJobColumns, useJobGridFormSchema } from './data';
import Form from './modules/form.vue';
import Logs from './modules/logs.vue';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [LogsModal, logsModalApi] = useVbenModal({
  connectedComponent: Logs,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useJobGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useJobColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getJobList({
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
  } as VxeTableGridOptions<SystemJobApi.JobItem>,
});

function onCreate() {
  formModalApi.setData(null).open();
}

function onEdit(row: SystemJobApi.JobItem) {
  formModalApi.setData(row).open();
}

function onLogs(row: SystemJobApi.JobItem) {
  logsModalApi.setData(row).open();
}

function onRun(row: SystemJobApi.JobItem) {
  Modal.confirm({
    content: $t('system.job.runConfirm', [row.name]),
    onOk: async () => {
      const result = await runJob(row.id);
      if (result.status === 1) {
        message.success($t('system.job.runSuccessMessage', [result.message]));
      } else {
        message.error(result.message);
      }
      gridApi.query();
    },
    title: $t('system.job.run'),
  });
}

function onToggle(row: SystemJobApi.JobItem) {
  const next = row.status === 1 ? 0 : 1;
  Modal.confirm({
    content:
      next === 1
        ? $t('system.job.enableConfirm', [row.name])
        : $t('system.job.disableConfirm', [row.name]),
    onOk: async () => {
      await setJobStatus(row.id, next);
      message.success(
        $t(
          next === 1 ? 'system.job.enableSuccess' : 'system.job.disableSuccess',
          [row.name],
        ),
      );
      gridApi.query();
    },
    title: next === 1 ? $t('system.job.enable') : $t('system.job.disable'),
  });
}

function onDelete(row: SystemJobApi.JobItem) {
  Modal.confirm({
    content: $t('system.job.deleteConfirm', [row.name]),
    okButtonProps: { danger: true },
    onOk: async () => {
      await deleteJob(row.id);
      message.success($t('ui.actionMessage.deleteSuccess', [row.name]));
      gridApi.query();
    },
    title: $t('ui.actionTitle.delete', [$t('system.job.name')]),
  });
}
</script>

<template>
  <Page auto-content-height>
    <FormModal @success="gridApi.query()" />
    <LogsModal />
    <Grid :table-title="$t('system.job.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'System:Job:Create'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              {{ $t('system.job.create') }}
            </Button>
          </template>
        </TableToolbar>
      </template>

      <template #cron="{ row }">
        <code class="rounded bg-muted px-1.5 py-0.5 text-xs">
          {{ row.cron }}
        </code>
      </template>

      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'green' : 'default'">
          {{
            row.status === 1
              ? $t('system.job.statusEnabled')
              : $t('system.job.statusDisabled')
          }}
        </Tag>
      </template>

      <template #retryPolicy="{ row }">
        <span v-if="row.retryTimes > 0">
          {{ row.retryTimes }} × {{ row.retryInterval }}s
        </span>
        <span v-else class="text-muted-foreground">
          {{ $t('system.job.retryNever') }}
        </span>
      </template>

      <template #lastRun="{ row }">
        <div v-if="row.lastRunAt" class="flex items-center gap-1">
          <span>{{ row.lastRunAt }}</span>
          <Tag :color="row.lastStatus === 1 ? 'green' : 'red'">
            {{
              row.lastStatus === 1
                ? $t('system.job.runSuccess')
                : $t('system.job.runFailed')
            }}
          </Tag>
        </div>
        <span v-else class="text-muted-foreground">
          {{ $t('system.job.neverRun') }}
        </span>
      </template>

      <template #action="{ row }">
        <VbenTableAction
          :actions="[
            {
              text: $t('system.job.run'),
              icon: 'lucide:play',
              auth: ['System:Job:Run'],
              onClick: () => onRun(row),
            },
            {
              text: $t('common.edit'),
              icon: 'lucide:edit',
              auth: ['System:Job:Edit'],
              onClick: () => onEdit(row),
            },
          ]"
          :dropdown-actions="[
            {
              text:
                row.status === 1
                  ? $t('system.job.disable')
                  : $t('system.job.enable'),
              icon: 'lucide:power',
              auth: ['System:Job:Edit'],
              onClick: () => onToggle(row),
            },
            {
              text: $t('system.job.logs'),
              icon: 'lucide:scroll-text',
              onClick: () => onLogs(row),
            },
            {
              text: $t('common.delete'),
              icon: 'lucide:trash-2',
              danger: true,
              auth: ['System:Job:Delete'],
              onClick: () => onDelete(row),
            },
          ]"
          align="center"
        />
      </template>
    </Grid>
  </Page>
</template>
