<script lang="ts" setup>
import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Modal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { batchUpdateUserDept, getDeptList } from '#/api';
import { $t } from '#/locales';
import { message } from '#/utils/message';

const emit = defineEmits<{ success: [] }>();

const ids = ref<string[]>([]);

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: [
    {
      component: 'ApiTreeSelect',
      componentProps: {
        allowClear: false,
        api: getDeptList,
        class: 'w-full',
        childrenField: 'children',
        labelField: 'name',
        placeholder: $t('system.user.batchDeptHelp'),
        valueField: 'id',
      },
      fieldName: 'deptId',
      help: $t('system.user.batchDeptHelp'),
      label: $t('system.user.dept'),
      rules: 'required',
    },
  ],
  showDefaultActions: false,
});

const [ModalComponent, modalApi] = useVbenModal<{ ids: string[] }>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    ids.value = modalApi.getData()?.ids ?? [];
    formApi.resetForm();
  },
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const { deptId } = (await formApi.getValues()) as { deptId?: string };
    if (!deptId) return;
    modalApi.lock();
    try {
      const result = await batchUpdateUserDept(ids.value, deptId);
      if (result.failed > 0) {
        const details = result.errors
          .slice(0, 10)
          .map((item) => `· ${item.message}`)
          .join('\n');
        Modal.warning({
          content: `成功 ${result.success} 个，失败 ${result.failed} 个。\n${details}`,
          title: $t('system.user.batchDeptTitle'),
        });
      } else {
        message.success(
          $t('system.user.batchDeptSuccess', [String(result.success)]),
        );
      }
      await modalApi.close();
      emit('success');
    } finally {
      modalApi.unlock();
    }
  },
  title: $t('system.user.batchDeptTitle'),
});
</script>

<template>
  <ModalComponent>
    <Form />
  </ModalComponent>
</template>
