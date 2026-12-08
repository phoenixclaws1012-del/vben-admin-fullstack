<script setup lang="ts">
import type { SystemJobApi } from '#/api';

import { computed, onMounted, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createJob, getJobHandlers, updateJob } from '#/api';
import { $t } from '#/locales';

import { useJobFormSchema } from '../data';

const emit = defineEmits<{
  success: [];
}>();

const formData = ref<SystemJobApi.JobItem>();
const handlerOptions = ref<Array<{ label: string; value: string }>>([]);

const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.job.name')])
    : $t('ui.actionTitle.create', [$t('system.job.name')]);
});

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: useJobFormSchema(handlerOptions.value),
  showDefaultActions: false,
});

onMounted(async () => {
  const handlers = await getJobHandlers();
  handlerOptions.value = handlers.map((item) => ({
    label: item.label,
    value: item.key,
  }));
  formApi.updateSchema([
    {
      componentProps: {
        options: handlerOptions.value,
        placeholder: $t('system.job.handlerPlaceholder'),
      },
      fieldName: 'handler',
    },
  ]);
});

const [Modal, modalApi] = useVbenModal<null | SystemJobApi.JobItem>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values = (await formApi.getValues()) as SystemJobApi.CreateJobInput;
    modalApi.lock();
    try {
      await (formData.value?.id
        ? updateJob(formData.value.id, {
            cron: values.cron,
            handler: values.handler,
            name: values.name,
            remark: values.remark,
            retryInterval: values.retryInterval,
            retryTimes: values.retryTimes,
          })
        : createJob(values));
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
        cron: data.cron,
        handler: data.handler,
        name: data.name,
        remark: data.remark ?? '',
        retryInterval: data.retryInterval,
        retryTimes: data.retryTimes,
        status: data.status,
      });
    } else {
      formData.value = undefined;
      formApi.reset();
      formApi.setValues({ retryInterval: 60, retryTimes: 0, status: 0 });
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
