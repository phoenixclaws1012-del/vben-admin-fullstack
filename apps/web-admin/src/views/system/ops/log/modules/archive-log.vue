<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemLogApi } from '#/api';

import { Page, useVbenDrawer } from '@vben/common-ui';

import { Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getArchiveLogs } from '#/api';
import { $t } from '#/locales';
import { createDateRangeCodec } from '#/utils/date-range-codec';

import { getActionLabel, getModuleLabel } from '../data';

interface ArchiveSearchFormValues extends Record<string, unknown> {
  createTime?: [Dayjs, Dayjs];
}

const searchCodec = createDateRangeCodec<ArchiveSearchFormValues>()({
  endField: 'endTime',
  rangeField: 'createTime',
  startField: 'startTime',
  withTime: true,
});

type ArchiveSearchSubmitValues = ReturnType<typeof searchCodec.encode>;

function useFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.log.username'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: $t('system.log.actions.create'), value: 'create' },
          { label: $t('system.log.actions.update'), value: 'update' },
          { label: $t('system.log.actions.delete'), value: 'delete' },
          { label: $t('system.log.actions.export'), value: 'export' },
          { label: $t('system.log.actions.clear'), value: 'clear' },
        ],
      },
      fieldName: 'action',
      label: $t('system.log.action'),
    },
    {
      component: 'RangePicker',
      componentProps: { class: 'w-full', showTime: true },
      fieldName: 'createTime',
      label: $t('system.log.createTime'),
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
        field: 'createTime',
        title: $t('system.log.createTime'),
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
        field: 'module',
        slots: { default: 'module' },
        title: $t('system.log.module'),
        width: 120,
      },
      {
        field: 'action',
        slots: { default: 'action' },
        title: $t('system.log.action'),
        width: 90,
      },
      {
        field: 'path',
        minWidth: 200,
        showOverflow: 'tooltip',
        title: $t('system.log.path'),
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
        field: 'status',
        slots: { default: 'status' },
        title: $t('system.log.status'),
        width: 90,
      },
      {
        field: 'archivedAt',
        showOverflow: 'tooltip',
        title: $t('system.log.archivedAt'),
        width: 180,
      },
    ],
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues: ArchiveSearchSubmitValues) => {
          return await getArchiveLogs({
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
  } as VxeTableGridOptions<SystemLogApi.OperationLog>,
});

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="$t('system.log.archiveTitle')">
    <Page auto-content-height>
      <Grid :table-title="$t('system.log.archiveTitle')">
        <template #module="{ row }">
          <Tag color="blue">{{ getModuleLabel(row.module) }}</Tag>
        </template>
        <template #action="{ row }">
          <Tag>{{ getActionLabel(row.action) }}</Tag>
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
