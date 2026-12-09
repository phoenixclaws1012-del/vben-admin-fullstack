<script lang="ts" setup>
import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Modal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { batchUpdateUserPosts, getPostOptions } from '#/api';
import { $t } from '#/locales';
import { message } from '#/utils/message';

const emit = defineEmits<{ success: [] }>();

const ids = ref<string[]>([]);
const postOptions = ref<{ label: string; value: string }[]>([]);

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: [
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        mode: 'multiple',
        options: postOptions,
        placeholder: $t('system.user.batchPostsHelp'),
        showSearch: true,
        optionFilterProp: 'label',
      },
      fieldName: 'postIds',
      help: $t('system.user.batchPostsHelp'),
      label: $t('system.user.batchPosts'),
    },
  ],
  showDefaultActions: false,
});

const [ModalComponent, modalApi] = useVbenModal<{ ids: string[] }>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    ids.value = modalApi.getData()?.ids ?? [];
    formApi.resetForm();
    const options = await getPostOptions();
    postOptions.value = options.map((item) => ({
      label: `${item.name}（${item.code}）`,
      value: item.id,
    }));
    formApi.updateSchema([
      {
        componentProps: { options: postOptions.value },
        fieldName: 'postIds',
      },
    ]);
  },
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const { postIds = [] } = (await formApi.getValues()) as {
      postIds?: string[];
    };
    modalApi.lock();
    try {
      const result = await batchUpdateUserPosts(ids.value, postIds);
      if (result.failed > 0) {
        const details = result.errors
          .slice(0, 10)
          .map((item) => `· ${item.message}`)
          .join('\n');
        Modal.warning({
          content: `成功 ${result.success} 个，失败 ${result.failed} 个。\n${details}`,
          title: $t('system.user.batchPostsTitle'),
        });
      } else {
        message.success(
          $t('system.user.batchPostsSuccess', [String(result.success)]),
        );
      }
      await modalApi.close();
      emit('success');
    } finally {
      modalApi.unlock();
    }
  },
  title: $t('system.user.batchPostsTitle'),
});
</script>

<template>
  <ModalComponent>
    <Form />
  </ModalComponent>
</template>
