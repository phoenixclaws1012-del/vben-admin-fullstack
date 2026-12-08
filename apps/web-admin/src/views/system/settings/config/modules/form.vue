<script lang="ts" setup>
import type { SystemConfigApi } from '#/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createConfig, updateConfig } from '#/api';
import { $t } from '#/locales';

import { useConfigFormSchema } from '../data';

const emit = defineEmits<{
  success: [];
}>();

const formData = ref<SystemConfigApi.Config>();

const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.config.name')])
    : $t('ui.actionTitle.create', [$t('system.config.name')]);
});

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: useConfigFormSchema(() => !!formData.value?.id),
  showDefaultActions: false,
});

const [Modal, modalApi] = useVbenModal<null | SystemConfigApi.Config>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values =
      (await formApi.getValues()) as SystemConfigApi.CreateConfigInput & {
        sort?: number;
      };
    // 配置键与值类型创建后不可改，编辑时不能回传，否则会被 DTO 白名单拒绝
    const editable: Partial<SystemConfigApi.CreateConfigInput> = { ...values };
    delete editable.configKey;
    delete editable.valueType;
    // 敏感值留空表示不修改，不能把已有值清空
    if (
      formData.value?.id &&
      formData.value.isSecret &&
      !editable.configValue
    ) {
      delete editable.configValue;
    }
    modalApi.lock();
    try {
      const id = formData.value?.id;
      await (id ? updateConfig(id, editable) : createConfig(values));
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
        ...data,
        configValue: data.isSecret ? '' : data.configValue,
      });
    } else {
      formData.value = undefined;
      formApi.reset();
      formApi.setValues({ category: 'basic', isPublic: false, sort: 0 });
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :title="getTitle">
    <Form class="mx-4" />
  </Modal>
</template>
