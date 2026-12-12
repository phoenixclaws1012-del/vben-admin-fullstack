<script lang="ts" setup>
import type { AgentEvalCase } from '@vben/contracts';

import type { VbenFormSchema } from '#/adapter/form';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenForm, useVbenModal } from '@vben/common-ui';

import { createEvalCase, getMetricList } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';
import { FEEDBACK_REASON_LABELS } from './feedback-meta';

/**
 * 把负反馈转成评测用例。
 *
 * 反馈只负责带出原始问题和标签；期望指标必须由运营选择，避免把一次
 * 错误答案直接当成“标准答案”污染评测集。
 */
const emit = defineEmits<{ created: [AgentEvalCase] }>();

interface MetricOption {
  disabled?: boolean;
  label: string;
  value: string;
}

const metricOptions = ref<MetricOption[]>([]);
const feedback = ref<AgentApi.Feedback | null>(null);

const schema: VbenFormSchema[] = [
  {
    component: 'Textarea',
    componentProps: { rows: 4, placeholder: '用户可能提出的问题' },
    fieldName: 'input',
    label: '问题',
    rules: 'required',
  },
  {
    component: 'Select',
    componentProps: {
      maxTagCount: 3,
      mode: 'multiple',
      optionFilterProp: 'label',
      options: metricOptions.value,
      placeholder: '选择期望命中的指标',
      showSearch: true,
    },
    fieldName: 'expected',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '期望指标',
    rules: 'selectRequired',
  },
  {
    component: 'Input',
    componentProps: { placeholder: '逗号分隔，可选' },
    fieldName: 'tags',
    label: '标签',
  },
  {
    component: 'Switch',
    fieldName: 'enabled',
    label: '参与评测',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

const title = computed(() =>
  feedback.value ? `转评测 · ${feedback.value.agentKey}` : '转评测用例',
);

const [Modal, modalApi] = useVbenModal({
  async onConfirm() {
    const data = feedback.value;
    if (!data) return;
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as {
      enabled?: boolean;
      expected?: string[];
      input?: string;
      tags?: string;
    };
    const expected = normalizeList(values.expected ?? []);
    if (expected.length === 0) {
      message.warning('期望指标至少选择一项');
      return;
    }
    modalApi.lock();
    try {
      const created = await createEvalCase({
        agentKey: data.agentKey,
        enabled: values.enabled ?? true,
        expected,
        input: (values.input ?? '').trim(),
        tags: normalizeList(values.tags ?? ''),
      });
      message.success('已加入评测集');
      emit('created', created);
      modalApi.close();
    } catch (error) {
      if (!isHandledHttpError(error))
        message.error('加入评测集失败，请稍后重试');
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    feedback.value = (modalApi.getData() as AgentApi.Feedback | null) ?? null;
    if (!feedback.value) return;
    formApi.reset();
    formApi.setValues({
      enabled: true,
      expected: [],
      input: feedback.value.question,
      tags: `用户反馈,${FEEDBACK_REASON_LABELS[feedback.value.reasonCode ?? 'other']}`,
    });
    await loadMetrics();
  },
});

async function loadMetrics() {
  try {
    const metrics = await getMetricList();
    metricOptions.value = metrics.map((item) => ({
      disabled: item.status !== 1,
      label: `${item.name}（${item.key}）`,
      value: item.key,
    }));
    formApi.updateSchema([
      {
        componentProps: { options: metricOptions.value },
        fieldName: 'expected',
      },
    ]);
  } catch (error) {
    if (!isHandledHttpError(error)) message.error('指标目录加载失败');
  }
}

/** 去空、去重；逗号分隔的标签也走同一套清洗 */
function normalizeList(value: string | string[]): string[] {
  const list = Array.isArray(value) ? value : value.split(',');
  return [...new Set(list.map((item) => item.trim()).filter(Boolean))];
}

defineExpose({
  show(row: AgentApi.Feedback) {
    modalApi.setData(row).open();
  },
});
</script>

<template>
  <Modal :class="MODAL_WIDTH.md" :title="title">
    <Form class="mx-4" />
  </Modal>
</template>
