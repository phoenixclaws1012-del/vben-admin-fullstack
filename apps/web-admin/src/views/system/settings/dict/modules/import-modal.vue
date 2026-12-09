<script lang="ts" setup>
import type { SystemDictApi } from '#/api';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Button } from 'antdv-next';

import {
  downloadDictImportTemplate,
  importDicts,
  waitTransferTask,
} from '#/api';
import { $t } from '#/locales';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

const emit = defineEmits<{ success: [] }>();

const router = useRouter();

const fileInput = ref<HTMLInputElement>();
const file = ref<File>();
const importing = ref(false);
const result = ref<SystemDictApi.DictImportResult>();

const [Modal, modalApi] = useVbenModal({
  onOpenChange(isOpen) {
    if (isOpen) reset();
  },
  showCancelButton: false,
  showConfirmButton: false,
});

function reset() {
  file.value = undefined;
  result.value = undefined;
  if (fileInput.value) fileInput.value.value = '';
}

function chooseFile() {
  fileInput.value?.click();
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0];
  if (!selected) return;
  if (!/\.(csv|xlsx)$/i.test(selected.name)) {
    message.warning($t('system.dict.fileTypeTip'));
    input.value = '';
    return;
  }
  file.value = selected;
  result.value = undefined;
}

async function downloadTemplate() {
  const blob = await downloadDictImportTemplate();
  downloadBlob(blob, 'dict-import-template.csv');
}

async function startImport() {
  if (!file.value) return;
  importing.value = true;
  try {
    const enqueue = await importDicts(file.value);
    message.info($t('system.transfer.importQueued'));
    const task = await waitTransferTask(enqueue.taskId);
    result.value = {
      errors: [],
      failed: task.failed,
      success: task.success,
      total: task.total,
    };
    if (task.success > 0) emit('success');
    if (task.failed === 0) {
      message.success($t('system.dict.importSuccess', [task.success]));
    } else {
      message.warning(
        $t('system.dict.importPartial', [task.success, task.failed]),
      );
    }
  } catch (error) {
    // HTTP 错误已由请求拦截器提示，避免重复且无信息量的报错
    if (!isHandledHttpError(error)) {
      message.error(error instanceof Error ? error.message : String(error));
    }
  } finally {
    importing.value = false;
  }
}

function goTransferCenter() {
  modalApi.close();
  void router.push('/system/transfer');
}

defineExpose({ modalApi });
</script>

<template>
  <Modal :title="$t('system.dict.importTitle')" class="w-[640px] max-w-[92vw]">
    <div class="flex flex-col gap-4">
      <Alert show-icon type="info">
        <template #message>
          {{ $t('system.dict.importHint') }}
        </template>
        <template #description>
          {{ $t('system.dict.importHintDetail') }}
        </template>
      </Alert>

      <div class="flex flex-wrap items-center gap-3">
        <Button @click="downloadTemplate">
          {{ $t('system.dict.downloadTemplate') }}
        </Button>
        <Button @click="chooseFile">{{ $t('system.dict.chooseFile') }}</Button>
        <span class="text-sm text-muted-foreground">
          {{ file?.name ?? $t('system.dict.noFile') }}
        </span>
        <Button
          :disabled="!file"
          :loading="importing"
          type="primary"
          @click="startImport"
        >
          {{ $t('system.dict.startImport') }}
        </Button>
      </div>
      <input
        ref="fileInput"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        class="hidden"
        type="file"
        @change="onFileChange"
      />

      <template v-if="result">
        <Alert
          :message="
            $t('system.dict.importResult', [
              result.total,
              result.success,
              result.failed,
            ])
          "
          :type="result.failed > 0 ? 'warning' : 'success'"
          show-icon
        />
        <div
          v-if="result.failed > 0"
          class="flex flex-wrap items-center justify-between gap-2"
        >
          <span class="text-sm text-muted-foreground">
            {{ $t('system.transfer.importErrorHint') }}
          </span>
          <Button @click="goTransferCenter">
            {{ $t('system.transfer.goCenter') }}
          </Button>
        </div>
      </template>

      <div class="flex justify-end">
        <Button @click="modalApi.close()">{{ $t('common.close') }}</Button>
      </div>
    </div>
  </Modal>
</template>
