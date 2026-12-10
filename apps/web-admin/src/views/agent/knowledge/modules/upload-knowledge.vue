<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Button } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { uploadKnowledge } from '#/api/agent';
import { message } from '#/utils/message';

const emit = defineEmits<{
  success: [];
}>();

const file = ref<File>();
const fileInput = ref<HTMLInputElement>();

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
    const values = (await formApi.getValues()) as {
      aclScope?: string;
      title?: string;
    };
    modalApi.lock();
    try {
      await uploadKnowledge(file.value, values);
      modalApi.close();
      emit('success');
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    file.value = undefined;
    formApi.reset();
    formApi.setValues({ aclScope: 'all' });
  },
});

function onSelectFile() {
  fileInput.value?.click();
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  file.value = input.files?.[0];
  input.value = '';
}

defineExpose({ modalApi });
</script>

<template>
  <Modal class="w-[520px]" title="上传知识文档">
    <Form class="mx-4" />
    <div class="mx-4 mt-3 rounded-md border border-dashed p-3">
      <input
        ref="fileInput"
        accept=".md,.markdown,.txt,.pdf,.docx"
        class="hidden"
        type="file"
        @change="onFileChange"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="truncate text-sm text-foreground/70">{{ fileName }}</span>
        <Button size="small" @click="onSelectFile">选择文件</Button>
      </div>
      <p class="mt-2 text-xs text-foreground/50">
        当前支持 Markdown/TXT/PDF/DOCX，单文件不超过 20 MB；扫描件 PDF 暂不支持
        OCR，上传后会在后台解析并生成向量。
      </p>
    </div>
  </Modal>
</template>
