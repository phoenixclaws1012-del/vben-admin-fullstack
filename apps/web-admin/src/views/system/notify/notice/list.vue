<script setup lang="ts">
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemNoticeApi } from '#/api';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Modal, Tag } from 'antdv-next';

import { useVbenVxeGrid, VbenTableAction } from '#/adapter/vxe-table';
import {
  deleteNotice,
  getNoticeList,
  publishNotice,
  withdrawNotice,
} from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import {
  NOTICE_STATUS_OPTIONS,
  NOTICE_TYPE_OPTIONS,
  useNoticeColumns,
  useNoticeGridFormSchema,
} from './data';
import Detail from './modules/detail.vue';
import Form from './modules/form.vue';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [DetailModal, detailModalApi] = useVbenModal({
  connectedComponent: Detail,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useNoticeGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useNoticeColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getNoticeList({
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
  } as VxeTableGridOptions<SystemNoticeApi.NoticeItem>,
});

function onCreate() {
  formModalApi.setData(null).open();
}

function onEdit(row: SystemNoticeApi.NoticeItem) {
  formModalApi.setData(row).open();
}

function onDetail(row: SystemNoticeApi.NoticeItem) {
  detailModalApi.setData(row).open();
}

function onPublish(row: SystemNoticeApi.NoticeItem) {
  Modal.confirm({
    content: $t('system.notice.publishConfirm', [row.title]),
    onOk: async () => {
      await publishNotice(row.id);
      message.success($t('system.notice.publishSuccess', [row.title]));
      gridApi.query();
    },
    title: $t('system.notice.publish'),
  });
}

function onWithdraw(row: SystemNoticeApi.NoticeItem) {
  Modal.confirm({
    content: $t('system.notice.withdrawConfirm', [row.title]),
    onOk: async () => {
      await withdrawNotice(row.id);
      message.success($t('system.notice.withdrawSuccess', [row.title]));
      gridApi.query();
    },
    title: $t('system.notice.withdraw'),
  });
}

function onDelete(row: SystemNoticeApi.NoticeItem) {
  Modal.confirm({
    content: $t('system.notice.deleteConfirm', [row.title]),
    okButtonProps: { danger: true },
    onOk: async () => {
      await deleteNotice(row.id);
      message.success($t('ui.actionMessage.deleteSuccess', [row.title]));
      gridApi.query();
    },
    title: $t('ui.actionTitle.delete', [$t('system.notice.name')]),
  });
}

function refreshGrid() {
  gridApi.query();
}

function typeLabel(type: number) {
  return NOTICE_TYPE_OPTIONS.find((item) => item.value === type)?.label ?? '';
}

function statusLabel(status: number) {
  return (
    NOTICE_STATUS_OPTIONS.find((item) => item.value === status)?.label ?? ''
  );
}

function statusColor(status: number) {
  if (status === 1) return 'green';
  if (status === 2) return 'orange';
  return 'default';
}
</script>

<template>
  <Page auto-content-height>
    <FormModal @success="refreshGrid" />
    <DetailModal />
    <Grid :table-title="$t('system.notice.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'System:Notice:Create'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              {{ $t('system.notice.create') }}
            </Button>
          </template>
        </TableToolbar>
      </template>

      <template #type="{ row }">
        <Tag :color="row.type === 1 ? 'blue' : 'purple'">
          {{ typeLabel(row.type) }}
        </Tag>
      </template>

      <template #status="{ row }">
        <Tag :color="statusColor(row.status)">
          {{ statusLabel(row.status) }}
        </Tag>
      </template>

      <template #dept="{ row }">
        <span v-if="row.deptId">
          {{ row.deptName
          }}<template v-if="row.includeChild">
            （{{ $t('system.notice.includeChildShort') }}）</template>
        </span>
        <Tag v-else color="default">{{ $t('system.notice.audienceAll') }}</Tag>
      </template>

      <template #action="{ row }">
        <VbenTableAction
          :actions="[
            {
              text: $t('system.notice.detail'),
              icon: 'lucide:eye',
              onClick: () => onDetail(row),
            },
            {
              text: $t('common.edit'),
              icon: 'lucide:edit',
              auth: ['System:Notice:Edit'],
              ifShow: row.status !== 1,
              onClick: () => onEdit(row),
            },
          ]"
          :dropdown-actions="[
            {
              text: $t('system.notice.publish'),
              icon: 'lucide:send',
              auth: ['System:Notice:Publish'],
              ifShow: row.status !== 1,
              onClick: () => onPublish(row),
            },
            {
              text: $t('system.notice.withdraw'),
              icon: 'lucide:undo-2',
              auth: ['System:Notice:Publish'],
              ifShow: row.status === 1,
              onClick: () => onWithdraw(row),
            },
            {
              text: $t('common.delete'),
              icon: 'lucide:trash-2',
              danger: true,
              auth: ['System:Notice:Delete'],
              onClick: () => onDelete(row),
            },
          ]"
          align="center"
        />
      </template>
    </Grid>
  </Page>
</template>
