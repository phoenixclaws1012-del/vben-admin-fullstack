<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { SystemDictApi } from '#/api';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';
import { useDictStore } from '@vben/stores';

import { Button, Modal } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteDictType,
  exportDicts,
  getDictTypeList,
  refreshDictCache,
} from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

import { useTypeColumns, useTypeGridFormSchema } from './data';
import ImportModalComponent from './modules/import-modal.vue';
import Form from './modules/type-form.vue';

const router = useRouter();
const dictStore = useDictStore();

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [ImportModal, importModalApi] = useVbenModal({
  connectedComponent: ImportModalComponent,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useTypeGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useTypeColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getDictTypeList({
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
  } as VxeTableGridOptions<SystemDictApi.SystemDictType>,
});

function onActionClick({
  code,
  row,
}: OnActionClickParams<SystemDictApi.SystemDictType>) {
  switch (code) {
    case 'data': {
      onOpenData(row);
      break;
    }
    case 'delete': {
      onDelete(row);
      break;
    }
    case 'edit': {
      onEdit(row);
      break;
    }
  }
}

function onCreate() {
  formModalApi.setData(null).open();
}

function onEdit(row: SystemDictApi.SystemDictType) {
  formModalApi.setData(row).open();
}

function onOpenData(row: SystemDictApi.SystemDictType) {
  router.push({
    name: 'SystemDictData',
    params: { code: row.code },
  });
}

const exporting = ref(false);

async function onExport() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const blob = await exportDicts();
    downloadBlob(blob, `dict-export-${Date.now()}.csv`);
    message.success($t('system.dict.exportSuccess'));
  } finally {
    exporting.value = false;
  }
}

function onImportSuccess() {
  refreshGrid();
  dictStore.loadAllDicts(true);
}

async function onRefreshCache() {
  const hideLoading = message.loading({
    content: $t('system.dict.refreshingCache'),
    duration: 0,
  });
  try {
    await refreshDictCache();
    await dictStore.loadAllDicts(true);
    hideLoading();
    message.success($t('system.dict.refreshCacheSuccess'));
  } catch {
    hideLoading();
  }
}

function onDelete(row: SystemDictApi.SystemDictType) {
  Modal.confirm({
    content: $t('system.dict.deleteCascadeTip'),
    onOk: async () => {
      const hideLoading = message.loading({
        content: $t('ui.actionMessage.deleting', [row.name]),
        duration: 0,
        key: 'action_process_msg',
      });
      try {
        await deleteDictType(row.id);
        dictStore.refreshDict(row.code);
        message.success({
          content: $t('ui.actionMessage.deleteSuccess', [row.name]),
          key: 'action_process_msg',
        });
        refreshGrid();
      } catch {
        hideLoading();
      }
    },
    title: $t('ui.actionTitle.delete', [$t('system.dict.name')]),
  });
}

function refreshGrid() {
  gridApi.query();
}
</script>

<template>
  <Page auto-content-height>
    <FormModal @success="refreshGrid" />
    <ImportModal @success="onImportSuccess" />
    <Grid :table-title="$t('system.dict.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button v-access:code="'System:Dict:Edit'" @click="onRefreshCache">
              {{ $t('system.dict.refreshCache') }}
            </Button>
            <Button
              v-access:code="'System:Dict:Create'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              {{ $t('ui.actionTitle.create', [$t('system.dict.name')]) }}
            </Button>
          </template>
          <template #icons>
            <VxeButton
              v-access:code="'System:Dict:Create'"
              circle
              icon="vxe-icon-upload"
              :title="$t('system.dict.import')"
              @click="importModalApi.open()"
            />
            <VxeButton
              v-access:code="'System:Dict:List'"
              circle
              icon="vxe-icon-download"
              :loading="exporting"
              :title="$t('system.dict.export')"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #code="{ row }">
        <Button type="link" size="small" @click="onOpenData(row)">
          {{ row.code }}
        </Button>
      </template>
    </Grid>
  </Page>
</template>
