<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemUserApi } from '#/api/system/user';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Button } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { downloadUserImportTemplate, importUsers } from '#/api';
import { $t } from '#/locales';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';

const emit = defineEmits<{ success: [] }>();

const fileInput = ref<HTMLInputElement>();
const file = ref<File>();
const importing = ref(false);
const result = ref<SystemUserApi.UserImportResult>();

const [ErrorsGrid, errorsGridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      { field: 'row', title: '行号', width: 70 },
      { field: 'username', title: '登录账号', width: 130 },
      {
        field: 'message',
        minWidth: 200,
        showOverflow: 'tooltip',
        title: '失败原因',
      },
    ],
    data: [],
    height: 220,
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'row' },
  } as VxeTableGridOptions<SystemUserApi.UserImportError>,
});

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

function downloadFailedRows() {
  const importResult = result.value;
  if (!importResult?.errors.length) return;
  if (importResult.failedReport) {
    const binary = atob(importResult.failedReport);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.codePointAt(index) ?? 0;
    }
    downloadBlob(
      new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      `user-import-failed-${Date.now()}.xlsx`,
    );
    return;
  }
  const headers = [
    '行号',
    '登录账号',
    '姓名',
    '初始密码',
    '部门名称',
    '角色编码',
    '性别',
    '状态',
    '备注',
    '失败原因',
  ];
  const rows = importResult.errors.map((item) => {
    const data = item.data ?? {};
    return [
      item.row,
      data['登录账号'] ?? item.username ?? '',
      data['姓名'] ?? '',
      '', // 不把密码写回下载文件
      data['部门名称'] ?? '',
      data['角色编码'] ?? '',
      data['性别'] ?? '',
      data['状态'] ?? '',
      data['备注'] ?? '',
      item.message,
    ]
      .map((value) => `"${String(value).replaceAll('"', '""')}"`)
      .join(',');
  });
  downloadBlob(
    new Blob([`\uFEFF${headers.join(',')}\r\n${rows.join('\r\n')}\r\n`], {
      type: 'text/csv;charset=utf-8',
    }),
    `user-import-failed-${Date.now()}.csv`,
  );
}

async function startImport() {
  if (!file.value) return;
  importing.value = true;
  try {
    result.value = await importUsers(file.value);
    errorsGridApi.setGridOptions({ data: result.value.errors });
    if (result.value.success > 0) emit('success');
    if (result.value.failed === 0) {
      message.success(`导入完成，成功 ${result.value.success} 条`);
    } else {
      message.warning(
        `导入完成，成功 ${result.value.success} 条，失败 ${result.value.failed} 条`,
      );
    }
  } finally {
    importing.value = false;
  }
}
defineExpose({ modalApi });
</script>

<template>
  <Modal :title="$t('system.user.importTitle')" class="w-[640px] max-w-[92vw]">
    <div class="flex flex-col gap-4">
      <Alert show-icon type="info">
        <template #message>
          请按模板填写，单次最多 200 条，支持 CSV / XLSX，文件不超过 5MB。
        </template>
        <template #description>
          部门填写完整名称，角色填写编码（多个用逗号分隔，留空默认普通用户）；
          导入允许部分成功，失败行会在下方列出原因，并可下载失败明细。
        </template>
      </Alert>

      <div class="flex flex-wrap items-center gap-3">
        <Button @click="downloadTemplate">
          {{ $t('system.user.downloadTemplate') }}
        </Button>
        <Button @click="chooseFile">{{ $t('system.user.chooseFile') }}</Button>
        <span class="text-sm text-gray-500">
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
        <div v-if="result.errors.length > 0" class="flex justify-end">
          <Button @click="downloadFailedRows">下载失败明细</Button>
        </div>
        <ErrorsGrid v-if="result.errors.length > 0" />
      </template>

      <div class="flex justify-end">
        <Button @click="modalApi.close()">{{ $t('common.close') }}</Button>
      </div>
    </div>
  </Modal>
</template>
