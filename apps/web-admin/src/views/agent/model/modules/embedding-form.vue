<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createModel, getProviderList, updateModel } from '#/api/agent';
import { message } from '#/utils/message';

import { MODAL_WIDTH } from '../../shared/layout';

const emit = defineEmits<{
  success: [];
}>();

type EmbeddingFormValues = {
  contextWindow?: number;
  dimensions?: string;
  modelId: string;
  priceIn?: number;
  providerId?: string;
  status?: number;
};

const formData = ref<AgentApi.Model>();
const initialContext = ref<null | number>(null);
const providerOptions = ref<Array<{ label: string; value: string }>>([]);

const getTitle = computed(() =>
  formData.value ? '编辑向量模型' : '新增向量模型',
);

const schema: VbenFormSchema[] = [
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
      maxlength: 128,
      placeholder: '供应商侧的向量模型名，例如 BAAI/bge-m3',
    },
    fieldName: 'modelId',
    label: '供应商模型名',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      disabled: true,
    },
    defaultValue: '1024',
    fieldName: 'dimensions',
    help: '知识库固定 1024 维，维度不一致的模型不能用于当前知识库',
    label: '向量维度',
  },
  {
    component: 'InputNumber',
    componentProps: {
      min: 1,
      step: 1,
      style: { width: '100%' },
    },
    defaultValue: 8,
    fieldName: 'contextWindow',
    help: '单位 K，按供应商的向量输入上限填写',
    label: '输入上限（K）',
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
    componentProps: { min: 0, precision: 2, style: { width: '100%' } },
    defaultValue: 0,
    fieldName: 'priceIn',
    help: '每百万输入 token 的价格，未知填 0',
    label: '输入单价',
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
    const values = (await formApi.getValues()) as EmbeddingFormValues;
    if (!values.providerId) {
      message.warning('请选择供应商');
      return;
    }
    if (!values.modelId?.trim()) {
      message.warning('请填写供应商模型名');
      return;
    }
    const contextK = Number(values.contextWindow ?? 0);
    if (!Number.isFinite(contextK) || contextK < 1) {
      message.warning('输入上限需不小于 1K');
      return;
    }
    if (
      !Number.isFinite(Number(values.priceIn)) ||
      Number(values.priceIn) < 0
    ) {
      message.warning('单价不能为负数');
      return;
    }
    const contextKRounded = Number(contextK.toFixed(2));
    const payload = {
      capabilities: { embedding: true },
      contextWindow:
        initialContext.value !== null &&
        contextKRounded === Number((initialContext.value / 1024).toFixed(2))
          ? initialContext.value
          : Math.round(contextKRounded * 1024),
      modelId: values.modelId.trim(),
      priceCachedIn: 0,
      priceIn: values.priceIn ?? 0,
      priceOut: 0,
      providerId: values.providerId,
      status: values.status ?? 1,
    };

    modalApi.lock();
    try {
      const id = formData.value?.id;
      await (id ? updateModel(id, payload) : createModel(payload));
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
    initialContext.value = data?.contextWindow ?? null;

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
    ]);

    if (data) {
      formApi.setValues({
        contextWindow: Number((data.contextWindow / 1024).toFixed(2)),
        dimensions: '1024',
        modelId: data.modelId,
        priceIn: data.priceIn ?? 0,
        providerId: data.providerId,
        status: data.status,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        contextWindow: 8,
        dimensions: '1024',
        priceIn: 0,
        providerId: providerOptions.value[0]?.value ?? '',
        status: 1,
      });
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" :title="getTitle">
    <Form class="mx-4" />
  </Modal>
</template>
