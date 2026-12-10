<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Button } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { uploadKnowledge } from '#/api/agent';
import { message } from '#/utils/message';

import { MODAL_WIDTH } from '../../shared/layout';

const emit = defineEmits<{
  success: [];
}>();

/** 与后端 files.upload 校验保持一致：扩展名白名单 + 20MB */
const ALLOWED_EXTS = new Set(['docx', 'markdown', 'md', 'pdf', 'txt']);
const MAX_SIZE = 20 * 1024 * 1024;

const file = ref<File>();
const fileInput = ref<HTMLInputElement>();
const fileError = ref('');
const submitting = ref(false);

const schema: VbenFormSchema[] = [
  {
    component: 'Input',
    componentProps: { placeholder: '留空取文件名' },
    fieldName: 'title',
    label: '文档标题',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: 'all / dept:xxx / role:xxx',
    },
    defaultValue: 'all',
    fieldName: 'aclScope',
    help: 'all 表示所有有知识库权限的人可见；多个范围用英文逗号分隔',
    label: '可见范围',
    rules: 'required',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1 gap-x-4',
});

const fileName = computed(() => file.value?.name ?? '尚未选择文件');

const [Modal, modalApi] = useVbenModal({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    if (!file.value) {
      message.warning('请选择要上传的 Markdown/TXT/PDF/DOCX 文件');
      return;
    }
    const fileErr = validateFile(file.value);
    if (fileErr) {
      fileError.value = fileErr;
      return;
    }
    const values = (await formApi.getValues()) as {
      aclScope?: string;
      title?: string;
    };
    submitting.value = true;
    modalApi.lock();
    try {
      await uploadKnowledge(file.value, values);
      modalApi.close();
      emit('success');
    } catch {
      // 拦截器已展示后端真实原因；保留弹窗便于调整后重试
    } finally {
      submitting.value = false;
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    file.value = undefined;
    fileError.value = '';
    submitting.value = false;
    formApi.reset();
    formApi.setValues({ aclScope: 'all' });
  },
});

function extOf(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

/**
 * 校验文件类型与大小，返回错误文案；通过返回空串。
 *
 * @param f 选中的文件
 */
function validateFile(f: File): string {
  if (!ALLOWED_EXTS.has(extOf(f.name))) {
    return '仅支持 Markdown（.md/.markdown）、TXT、PDF、DOCX 文件';
  }
  if (f.size > MAX_SIZE) {
    return `文件大小不能超过 20 MB（当前 ${(f.size / 1024 / 1024).toFixed(1)} MB）`;
  }
  return '';
}

function onSelectFile() {
  fileInput.value?.click();
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  const err = validateFile(f);
  fileError.value = err;
  file.value = err ? undefined : f;
}

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.sm" title="上传知识文档">
    <Form class="mx-4" />
    <div class="mx-4 mt-3 rounded-md border border-dashed border-border p-3">
      <input
        ref="fileInput"
        accept=".md,.markdown,.txt,.pdf,.docx"
        class="hidden"
        type="file"
        @change="onFileChange"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="min-w-0 truncate text-sm text-muted-foreground">{{
          fileName
        }}</span>
        <Button :loading="submitting" size="small" @click="onSelectFile">
          选择文件
        </Button>
      </div>
      <p v-if="fileError" class="mt-2 text-xs text-destructive">
        {{ fileError }}
      </p>
      <p class="mt-2 text-xs text-muted-foreground">
        当前支持 Markdown/TXT/PDF/DOCX，单文件不超过 20 MB；扫描件 PDF 暂不支持
        OCR，上传后会在后台解析并生成向量。
      </p>
    </div>
  </Modal>
</template>
