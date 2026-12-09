<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenModal, z } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createModel, getProviderList, updateModel } from '#/api/agent';
import { message } from '#/utils/message';

const emit = defineEmits<{
  success: [];
}>();

const formData = ref<AgentApi.Model>();
const providerOptions = ref<Array<{ label: string; value: string }>>([]);

const getTitle = computed(() => (formData.value ? '编辑模型' : '新增模型'));

const schema: VbenFormSchema[] = [
  {
    component: 'Input',
    componentProps: {
      maxlength: 64,
      placeholder: '例如 standard-chat',
    },
    fieldName: 'key',
    help: '保存时统一转为小写，可填字母、数字、下划线和连字符',
    label: '模型 Key',
    rules: z
      .string()
      .regex(
        /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/,
        '只能由字母、数字、下划线和连字符组成',
      ),
  },
  {
    component: 'Select',
    componentProps: {
      options: providerOptions,
      placeholder: '请选择供应商',
    },
    fieldName: 'providerId',
    label: '供应商',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '供应商侧的模型名，例如 gpt-4.1',
    },
    fieldName: 'modelId',
    label: '供应商模型名',
    rules: 'required',
  },
  {
    component: 'RadioGroup',
    componentProps: {
      buttonStyle: 'solid',
      options: [
        { label: '启用', value: 1 },
        { label: '停用', value: 0 },
      ],
    },
    defaultValue: 1,
    fieldName: 'status',
    label: '状态',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 1024, style: { width: '100%' } },
    defaultValue: 32_768,
    fieldName: 'contextWindow',
    label: '上下文窗口',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 64, style: { width: '100%' } },
    defaultValue: 2048,
    fieldName: 'maxOutput',
    label: '最大输出',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 0, precision: 2, style: { width: '100%' } },
    defaultValue: 8,
    fieldName: 'priceIn',
    help: '每百万输入 token 的价格，用于成本折算',
    label: '输入单价',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 0, precision: 2, style: { width: '100%' } },
    defaultValue: 24,
    fieldName: 'priceOut',
    help: '每百万输出 token 的价格，用于成本折算',
    label: '输出单价',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2 md:col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2 gap-x-4',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Model | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as AgentApi.ModelInput;
    if (!values.providerId) {
      message.warning('请选择供应商');
      return;
    }
    modalApi.lock();
    try {
      const payload = {
        ...values,
        key: values.key.trim(),
        modelId: values.modelId.trim(),
      };
      await (formData.value
        ? updateModel(formData.value.id, payload)
        : createModel(payload));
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

    const providers = await getProviderList();
    providerOptions.value = providers.map((item) => ({
      label: `${item.name}（${item.code}）`,
      value: item.id,
    }));
    formApi.updateSchema([
      {
        componentProps: {
          options: providerOptions.value,
          placeholder: '请选择供应商',
        },
        fieldName: 'providerId',
      },
      {
        componentProps: { disabled: Boolean(data) },
        fieldName: 'key',
      },
    ]);

    if (data) {
      formApi.setValues({
        contextWindow: data.contextWindow,
        key: data.key,
        maxOutput: data.maxOutput,
        modelId: data.modelId,
        priceIn: data.priceIn,
        priceOut: data.priceOut,
        providerId: data.providerId,
        status: data.status,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        contextWindow: 32_768,
        maxOutput: 2048,
        priceIn: 8,
        priceOut: 24,
        providerId: providerOptions.value[0]?.value ?? '',
        status: 1,
      });
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal class="w-[760px]" :title="getTitle">
    <Form class="mx-4" />
  </Modal>
</template>
