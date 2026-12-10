<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { SystemFileApi } from '#/api';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Modal } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  cleanupSystemFiles,
  deleteSystemFile,
  getFileList,
  uploadSystemFile,
} from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { message } from '#/utils/message';
import { useUploadUrl } from '#/utils/upload-url';

import { isPreviewable, useColumns, useGridFormSchema } from './data';

const fileInput = ref<HTMLInputElement>();
/** 上传目录已改受控出口，浏览器直开要带 token */
const { signUrl } = useUploadUrl();

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getFileList({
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
  } as VxeTableGridOptions<SystemFileApi.SystemFile>,
});

function onActionClick({
  code,
  row,
}: OnActionClickParams<SystemFileApi.SystemFile>) {
  switch (code) {
    case 'copy': {
      onCopy(row);
      break;
    }
    case 'delete': {
      onDelete(row);
      break;
    }
    case 'download': {
      onDownload(row);
      break;
    }
    case 'preview': {
      if (isPreviewable(row.mime)) {
        window.open(signUrl(row.url), '_blank');
      } else {
        message.info($t('system.file.previewUnsupported'));
      }
      break;
    }
  }
}

function refreshGrid() {
  gridApi.query();
}

/** 选择文件后立即上传 */
async function onUploadChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  const hideLoading = message.loading({
    content: $t('system.file.upload'),
    duration: 0,
    key: 'file_upload',
  });
  try {
    await uploadSystemFile(file);
    message.success({
      content: $t('system.file.uploadSuccess'),
      key: 'file_upload',
    });
    refreshGrid();
  } catch {
    hideLoading();
  }
}

function onDownload(row: SystemFileApi.SystemFile) {
  const link = document.createElement('a');
  link.download = row.name;
  link.href = signUrl(row.url);
  link.target = '_blank';
  link.click();
}

async function onCopy(row: SystemFileApi.SystemFile) {
  try {
    await navigator.clipboard.writeText(
      `${window.location.origin}${signUrl(row.url)}`,
    );
    message.success($t('system.file.copied'));
  } catch {
    message.error($t('system.file.copyLink'));
  }
}

async function onDelete(row: SystemFileApi.SystemFile) {
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deleting', [row.name]),
    duration: 0,
    key: 'action_process_msg',
  });
  try {
    await deleteSystemFile(row.id);
    message.success({
      content: $t('ui.actionMessage.deleteSuccess', [row.name]),
      key: 'action_process_msg',
    });
    refreshGrid();
  } catch {
    hideLoading();
  }
}

/** 清理 7 天前未被引用的临时文件 */
function onCleanup() {
  Modal.confirm({
    async onOk() {
      const result = await cleanupSystemFiles(7);
      message.success($t('system.file.cleanupSuccess', [result.count]));
      refreshGrid();
    },
    content: $t('system.file.cleanupConfirm'),
    title: $t('system.file.cleanup'),
  });
}
</script>

<template>
  <Page auto-content-height>
    <input
      ref="fileInput"
      accept=".jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv,.doc,.docx,.txt,.zip"
      class="hidden"
      type="file"
      @change="onUploadChange"
    />
    <Grid :table-title="$t('system.file.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'System:File:Upload'"
              type="primary"
              @click="fileInput?.click()"
            >
              <Plus class="size-5" />
              {{ $t('system.file.upload') }}
            </Button>
            <Button
              v-access:code="'System:File:Delete'"
              danger
              @click="onCleanup"
            >
              {{ $t('system.file.cleanup') }}
            </Button>
          </template>
        </TableToolbar>
      </template>
    </Grid>
  </Page>
</template>
