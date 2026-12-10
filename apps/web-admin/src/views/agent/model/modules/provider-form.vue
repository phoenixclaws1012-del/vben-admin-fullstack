<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenModal, z } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createProvider, updateProvider } from '#/api/agent';
import { message } from '#/utils/message';

import { MODAL_WIDTH } from '../../shared/layout';

const emit = defineEmits<{
  success: [];
}>();

const formData = ref<AgentApi.Provider>();

const getTitle = computed(() => (formData.value ? '编辑供应商' : '新增供应商'));

const schema: VbenFormSchema[] = [
  {
    component: 'Input',
    componentProps: {
      maxlength: 64,
      placeholder: '例如 my-gateway',
    },
    fieldName: 'code',
    help: '保存时统一转为小写，可填字母、数字、下划线和连字符',
    label: '供应商编码',
    rules: z
      .string()
      .min(1, '请输入供应商编码')
      .regex(
        /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/,
        '只能由字母、数字、下划线和连字符组成',
      ),
  },
  {
    component: 'Input',
    componentProps: {
      maxlength: 64,
      placeholder: '例如 公司网关',
    },
    fieldName: 'name',
    label: '名称',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      maxlength: 256,
      placeholder: '兼容 OpenAI 协议，例如 https://api.openai.com/v1',
    },
    fieldName: 'baseUrl',
    label: 'Base URL',
    rules: z.string().min(1, '请输入 Base URL').url('请输入合法的 URL'),
  },
  {
    component: 'VbenInputPassword',
    componentProps: {
      placeholder: '新增时可留空，稍后补充',
    },
    fieldName: 'apiKey',
    help: '密钥使用 AES-GCM 加密入库，编辑时留空表示不修改',
    label: 'API Key',
  },
  {
    component: 'RadioGroup',
    componentProps: {
      buttonStyle: 'solid',
      options: [
        { label: '启用', value: true },
        { label: '停用', value: false },
      ],
    },
    defaultValue: true,
    fieldName: 'enabled',
    label: '状态',
  },
  {
    component: 'InputNumber',
    componentProps: {
      min: 1000,
      precision: 0,
      step: 1000,
      style: { width: '100%' },
    },
    defaultValue: 20_000,
    fieldName: 'timeoutMs',
    label: '超时（毫秒）',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { min: 0, precision: 0, style: { width: '100%' } },
    defaultValue: 1,
    fieldName: 'maxRetries',
    label: '最大重试',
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

const [Modal, modalApi] = useVbenModal<AgentApi.Provider | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as AgentApi.ProviderInput;
    const timeoutMs = Number(values.timeoutMs);
    const maxRetries = Number(values.maxRetries);
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) {
      message.warning('超时需不小于 1000 毫秒');
      return;
    }
    if (
      !Number.isFinite(maxRetries) ||
      maxRetries < 0 ||
      !Number.isInteger(maxRetries)
    ) {
      message.warning('最大重试需为不小于 0 的整数');
      return;
    }
    modalApi.lock();
    try {
      const current = formData.value;
      await (current
        ? updateProvider(current.id, {
            apiKey: values.apiKey || undefined,
            baseUrl: values.baseUrl.trim(),
            enabled: values.enabled,
            maxRetries,
            timeoutMs,
          })
        : createProvider({
            apiKey: values.apiKey?.trim() || undefined,
            baseUrl: values.baseUrl.trim(),
            code: values.code.trim(),
            enabled: values.enabled,
            maxRetries,
            name: values.name.trim(),
            timeoutMs,
          }));
      modalApi.close();
      emit('success');
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    formData.value = data ?? undefined;
    formApi.updateSchema([
      {
        componentProps: {
          disabled: Boolean(data),
        },
        fieldName: 'code',
      },
      {
        componentProps: {
          placeholder: data?.apiKeyMask
            ? '已配置密钥，留空表示不修改'
            : '新增时可留空，稍后补充',
        },
        fieldName: 'apiKey',
      },
    ]);

    if (data) {
      formApi.setValues({
        apiKey: '',
        baseUrl: data.baseUrl,
        code: data.code,
        enabled: data.enabled,
        maxRetries: data.maxRetries,
        name: data.name,
        timeoutMs: data.timeoutMs,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        baseUrl: 'https://api.openai.com/v1',
        enabled: true,
        maxRetries: 1,
        timeoutMs: 20_000,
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
