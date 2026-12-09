<script lang="ts" setup>
import type { SystemPostApi } from '#/api';

import { computed, nextTick, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Modal as AntModal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { createPost, updatePost } from '#/api';
import { $t } from '#/locales';

import { useFormSchema } from '../data';

const emit = defineEmits<{
  success: [];
}>();

const formData = ref<SystemPostApi.SystemPost>();

const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.post.name')])
    : $t('ui.actionTitle.create', [$t('system.post.name')]);
});

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: useFormSchema(),
  showDefaultActions: false,
});

const [Modal, modalApi] = useVbenModal<null | SystemPostApi.SystemPost>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values = (await formApi.getValues()) as SystemPostApi.UpdatePostInput;
    const id = formData.value?.id;
    const count = formData.value?.memberCount ?? 0;
    let force = false;
    // 停用仍有在岗用户的岗位时二次确认，确认后带 force 重试
    if (
      id &&
      formData.value?.status === 1 &&
      Number(values.status) === 0 &&
      count > 0
    ) {
      try {
        await new Promise((resolve, reject) => {
          AntModal.confirm({
            content: $t('system.post.disableConfirm', [String(count)]),
            okButtonProps: { danger: true },
            onCancel: () => reject(new Error('cancelled')),
            onOk: () => resolve(true),
            title: $t('system.post.disableConfirmTitle'),
          });
        });
      } catch {
        return;
      }
      force = true;
    }
    modalApi.lock();
    try {
      await (id
        ? updatePost(id, force ? { ...values, force: true } : values)
        : createPost(values as SystemPostApi.CreatePostInput));
      modalApi.close();
      emit('success');
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    formData.value = data ?? undefined;
    formApi.reset();
    // 岗位编码创建后不可修改，编辑时禁用输入
    formApi.updateSchema([
      { componentProps: { disabled: !!data?.id }, fieldName: 'code' },
    ]);
    await nextTick();
    if (data) formApi.setValues(data);
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :title="getTitle">
    <Form class="mx-4" />
  </Modal>
</template>
