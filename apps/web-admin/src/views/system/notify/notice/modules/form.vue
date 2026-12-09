<script setup lang="ts">
import type { SystemNoticeApi } from '#/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createNotice, updateNotice } from '#/api';
import { $t } from '#/locales';

import { useNoticeFormSchema } from '../data';

const emit = defineEmits<{
  success: [];
}>();

const formData = ref<SystemNoticeApi.NoticeItem>();

const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.notice.name')])
    : $t('ui.actionTitle.create', [$t('system.notice.name')]);
});

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: useNoticeFormSchema(),
  showDefaultActions: false,
});

const [Modal, modalApi] = useVbenModal<null | SystemNoticeApi.NoticeItem>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values =
      (await formApi.getValues()) as SystemNoticeApi.CreateNoticeInput;
    modalApi.lock();
    try {
      await (formData.value?.id
        ? updateNotice(formData.value.id, values)
        : createNotice(values));
      modalApi.close();
      emit('success');
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    if (data) {
      formData.value = data;
      formApi.setValues({
        content: data.content,
        deptId: data.deptId,
        includeChild: data.includeChild,
        remark: data.remark ?? '',
        title: data.title,
        type: data.type,
      });
    } else {
      formData.value = undefined;
      formApi.reset();
      formApi.setValues({ content: '', includeChild: false, type: 1 });
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :title="getTitle" class="w-[760px] max-w-[92vw]">
    <Form class="mx-4" />
  </Modal>
</template>
