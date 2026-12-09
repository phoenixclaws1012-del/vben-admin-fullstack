<script lang="ts" setup>
import type { SystemUserApi } from '#/api/system/user';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Button } from 'antdv-next';

import {
  downloadUserImportTemplate,
  importUsers,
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
const result = ref<SystemUserApi.UserImportResult>();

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
    message.warning('仅支持 CSV 或 XLSX 文件，请先下载模板');
    input.value = '';
    return;
  }
  file.value = selected;
  result.value = undefined;
}

async function downloadTemplate() {
  const blob = await downloadUserImportTemplate();
  downloadBlob(blob, 'user-import-template.xlsx');
}

async function startImport() {
  if (!file.value) return;
  importing.value = true;
  try {
    const enqueue = await importUsers(file.value);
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
      message.success(`导入完成，成功 ${task.success} 条`);
    } else {
      message.warning(
        `导入完成，成功 ${task.success} 条，失败 ${task.failed} 条`,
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
  <Modal :title="$t('system.user.importTitle')" class="w-[640px] max-w-[92vw]">
    <div class="flex flex-col gap-4">
      <Alert show-icon type="info">
        <template #message>
          请按模板填写，单次最多 200 条，单行不超过 16KB，支持 CSV /
          XLSX，文件不超过 5MB。
        </template>
        <template #description>
          部门填写完整名称，角色填写编码（多个用逗号分隔，留空默认普通用户）；
          岗位列为可选项，填岗位编码或名称（多个用逗号分隔），旧模板不含该列也可导入；
          导入在后台执行，完成后显示成功/失败条数，失败明细请到导入导出中心下载。
        </template>
      </Alert>

      <div class="flex flex-wrap items-center gap-3">
        <Button @click="downloadTemplate">
          {{ $t('system.user.downloadTemplate') }}
        </Button>
        <Button @click="chooseFile">{{ $t('system.user.chooseFile') }}</Button>
        <span class="text-sm text-muted-foreground">
          {{ file?.name ?? $t('system.user.noFile') }}
        </span>
        <Button
          :disabled="!file"
          :loading="importing"
          type="primary"
          @click="startImport"
        >
          {{ $t('system.user.startImport') }}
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
          :message="`共 ${result.total} 行，成功 ${result.success} 行，失败 ${result.failed} 行`"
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
