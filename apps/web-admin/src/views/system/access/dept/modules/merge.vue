<script lang="ts" setup>
import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Modal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { getDeptList, mergeDepts } from '#/api/system/dept';
import { $t } from '#/locales';
import { message } from '#/utils/message';

const emit = defineEmits<{ success: [] }>();

const source = ref<{ id: string; name: string }>();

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
        placeholder: $t('system.dept.mergeHelp'),
        valueField: 'id',
      },
      fieldName: 'targetId',
      help: $t('system.dept.mergeHelp'),
      label: $t('system.dept.mergeTarget'),
      rules: 'required',
    },
  ],
  showDefaultActions: false,
});

const [ModalComponent, modalApi] = useVbenModal<{ id: string; name: string }>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    source.value = modalApi.getData();
    formApi.resetForm();
  },
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid || !source.value) return;
    const { targetId } = (await formApi.getValues()) as { targetId?: string };
    if (!targetId) return;
    if (targetId === source.value.id) {
      message.warning($t('system.dept.mergeSelf'));
      return;
    }
    const sourceName = source.value.name;
    const confirmed = await new Promise<boolean>((resolve) => {
      Modal.confirm({
        content: $t('system.dept.mergeConfirm', [sourceName]),
        okButtonProps: { danger: true },
        onCancel: () => resolve(false),
        onOk: () => resolve(true),
        title: $t('system.dept.mergeTitle'),
      });
    });
    if (!confirmed) return;
    modalApi.lock();
    try {
      const result = await mergeDepts(source.value.id, targetId);
      message.success(
        $t('system.dept.mergeSuccess', [
          String(result.users),
          String(result.children),
        ]),
      );
      await modalApi.close();
      emit('success');
    } finally {
      modalApi.unlock();
    }
  },
  title: $t('system.dept.mergeTitle'),
});
</script>

<template>
  <ModalComponent>
    <Form />
  </ModalComponent>
</template>
