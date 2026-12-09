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

type ModelFormValues = Omit<AgentApi.ModelInput, 'capabilities' | 'key'> & {
  capabilities?: string[];
  key?: string;
};

const capabilityOptions = [
  { label: '工具调用', value: 'toolCall' },
  { label: '结构化输出', value: 'structuredOutput' },
  { label: '视觉理解', value: 'vision' },
  { label: '深度推理', value: 'reasoning' },
  { label: '流式输出', value: 'streaming' },
];

const formData = ref<AgentApi.Model>();
const initialTokens = ref<null | {
  contextWindow: number;
  maxOutput: number;
}>(null);
const providerOptions = ref<Array<{ label: string; value: string }>>([]);

const getTitle = computed(() => (formData.value ? '编辑模型' : '新增模型'));

const schema: VbenFormSchema[] = [
  {
    component: 'Input',
    componentProps: {
      maxlength: 64,
      placeholder: '留空自动生成，例如 zai-org-glm-5.3-flash',
    },
    fieldName: 'key',
    help: '内部引用名，留空会按供应商模型名自动生成',
    label: '模型 Key',
    rules: z
      .string()
      .refine(
        (value) => !value || /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,63}$/.test(value),
        '只能由字母、数字、点、下划线、斜杠和连字符组成',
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
    componentProps: {
      min: 1,
      step: 1,
      style: { width: '100%' },
    },
    defaultValue: 32,
    fieldName: 'contextWindow',
    help: '单位 K，1K = 1024 tokens；1M 填 1024',
    label: '上下文窗口（K）',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: {
      min: 0.0625,
      step: 1,
      style: { width: '100%' },
    },
    defaultValue: 2,
    fieldName: 'maxOutput',
    help: '单位 K，1K = 1024 tokens；1M 填 1024',
    label: '最大输出（K）',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 0, precision: 2, style: { width: '100%' } },
    defaultValue: 8,
    fieldName: 'priceIn',
    help: '每百万输入 token 中未命中缓存部分的价格',
    label: '输入单价',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 0, precision: 2, style: { width: '100%' } },
    defaultValue: 0,
    fieldName: 'priceCachedIn',
    help: '每百万命中缓存输入 token 的价格，未知填 0',
    label: '缓存命中单价',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 0, precision: 2, style: { width: '100%' } },
    defaultValue: 24,
    fieldName: 'priceOut',
    help: '每百万输出 token 的价格，用于成本折算',
    label: '输出单价',
  },
  {
    component: 'CheckboxGroup',
    componentProps: {
      options: capabilityOptions,
    },
    fieldName: 'capabilities',
    formItemClass: 'col-span-2 md:col-span-2',
    help: '仅做配置记录；运行时按工具能力决定是否挂工具',
    label: '模型能力',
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
    const values = (await formApi.getValues()) as ModelFormValues;
    if (!values.providerId) {
      message.warning('请选择供应商');
      return;
    }
    const { capabilities: selected, key, ...rest } = values;
    const capabilities = Object.fromEntries(
      capabilityOptions.map((item) => [
        item.value,
        selected?.includes(item.value) ?? false,
      ]),
    );
    const initial = initialTokens.value;
    const contextK = Number((rest.contextWindow ?? 0).toFixed(2));
    const maxOutputK = Number((rest.maxOutput ?? 0).toFixed(2));
    const payload = {
      ...rest,
      capabilities,
      contextWindow:
        initial &&
        contextK === Number((initial.contextWindow / 1024).toFixed(2))
          ? initial.contextWindow
          : Math.round(contextK * 1024),
      maxOutput:
        initial && maxOutputK === Number((initial.maxOutput / 1024).toFixed(2))
          ? initial.maxOutput
          : Math.round(maxOutputK * 1024),
      modelId: rest.modelId.trim(),
    };

    modalApi.lock();
    try {
      if (formData.value) {
        await updateModel(formData.value.id, payload);
      } else {
        const trimmedKey = key?.trim();
        await createModel({
          ...payload,
          ...(trimmedKey ? { key: trimmedKey } : {}),
        });
      }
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
    initialTokens.value = data
      ? { contextWindow: data.contextWindow, maxOutput: data.maxOutput }
      : null;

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
        capabilities: Object.entries(data.capabilities ?? {})
          .filter(([, enabled]) => enabled)
          .map(([key]) => key),
        contextWindow: Number((data.contextWindow / 1024).toFixed(2)),
        key: data.key,
        maxOutput: Number((data.maxOutput / 1024).toFixed(2)),
        modelId: data.modelId,
        priceCachedIn: data.priceCachedIn ?? 0,
        priceIn: data.priceIn,
        priceOut: data.priceOut,
        providerId: data.providerId,
        status: data.status,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        capabilities: ['toolCall', 'streaming'],
        contextWindow: 32,
        maxOutput: 2,
        priceCachedIn: 0,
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
