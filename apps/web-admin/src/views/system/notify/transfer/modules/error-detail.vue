<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemTransferApi } from '#/api';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Modal as AntdModal, Button } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  downloadTransferError,
  getTransferErrors,
  retryTransferFailed,
} from '#/api';
import { $t } from '#/locales';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

const currentTask = ref<SystemTransferApi.TransferTaskItem>();
const onRetried = ref<() => void>();
const retrying = ref(false);

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      {
        field: 'row',
        title: $t('system.transfer.rowNo'),
        width: 80,
      },
      {
        field: 'username',
        title: $t('system.transfer.moduleUser'),
        width: 140,
      },
      {
        field: 'message',
        minWidth: 320,
        showOverflow: 'tooltip',
        title: $t('system.transfer.errorReason'),
      },
    ],
    height: 380,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          return await getTransferErrors(currentTask.value?.id ?? '', {
            page: page.currentPage,
            pageSize: page.pageSize,
          });
        },
      },
    },
    rowConfig: { keyField: 'row' },
    toolbarConfig: { refresh: true, zoom: true },
  } as VxeTableGridOptions<
    SystemTransferApi.TransferErrorPage['items'][number]
  >,
});

const [Modal, modalApi] = useVbenModal({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData() as {
      onRetried?: () => void;
      task: SystemTransferApi.TransferTaskItem;
    };
    currentTask.value = data.task;
    onRetried.value = data.onRetried;
    gridApi.query();
  },
});

async function onDownloadError() {
  const task = currentTask.value;
  if (!task) return;
  const blob = await downloadTransferError(task.id);
  downloadBlob(blob, `${task.fileName.replace(/\.[^.]+$/, '')}-errors.csv`);
  message.success($t('system.transfer.downloadErrorFile'));
}

function onRetry() {
  const task = currentTask.value;
  if (!task) return;
  AntdModal.confirm({
    content: $t('system.transfer.retryConfirm', [String(task.failed)]),
    onOk: async () => {
      retrying.value = true;
      try {
        await retryTransferFailed(task.id);
        message.success($t('system.transfer.retrySubmitted'));
        modalApi.close();
        onRetried.value?.();
      } finally {
        retrying.value = false;
      }
    },
    title: $t('system.transfer.retryConfirmTitle'),
  });
}

defineExpose({ modalApi });
</script>

<template>
  <Modal
    :title="`${$t('system.transfer.errorDetail')} · ${currentTask?.fileName ?? ''}`"
    class="w-[820px]"
  >
    <Grid />
    <div class="mt-4 flex justify-end gap-2">
      <Button @click="onDownloadError">
        {{ $t('system.transfer.downloadErrorFile') }}
      </Button>
      <Button
        v-access:code="'System:Transfer:Create'"
        :disabled="!currentTask?.canRetry"
        :loading="retrying"
        type="primary"
        @click="onRetry"
      >
        {{ $t('system.transfer.retryFailed') }}
      </Button>
      <Button @click="modalApi.close()">
        {{ $t('common.close') }}
      </Button>
    </div>
  </Modal>
</template>
