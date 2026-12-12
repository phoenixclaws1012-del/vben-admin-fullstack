<script lang="ts" setup>
import type { MetricFormValues, ValidationIssue } from '../model';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { createMetric, updateMetric } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';
import { FIELD_LABELS, useMetricFormSchema } from '../data';
import {
  buildCreateMetricValues,
  buildMetricFormValues,
  buildMetricPayload,
  readIssues,
} from '../model';

/**
 * 新增 / 编辑指标。
 *
 * 保存期校验不通过（422）时保留弹窗与已填表单，把 `details.issues`
 * 逐项展示；成功才关闭并 emit success。
 */
const emit = defineEmits<{
  success: [];
}>();

const editing = ref<AgentApi.Metric | null>(null);
const formIssues = ref<ValidationIssue[]>([]);
const title = computed(() => (editing.value ? '编辑指标' : '新增指标'));

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2 md:col-span-1',
    labelWidth: 'auto',
  },
  schema: useMetricFormSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2 gap-x-4',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Metric | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as MetricFormValues;
    let payload: Partial<AgentApi.Metric>;
    try {
      payload = buildMetricPayload(values);
    } catch (error) {
      message.warning((error as Error).message || '指标配置不完整');
      return;
    }
    modalApi.lock();
    formIssues.value = [];
    try {
      await (editing.value
        ? updateMetric(editing.value.id, payload)
        : createMetric(payload));
      message.success('已保存');
      modalApi.close();
      emit('success');
    } catch (error) {
      // 校验不通过：保留弹窗与已填表单，展示后端返回的逐项问题；
      // HTTP 错误的全局提示已由请求拦截器弹出，这里只补 issues 明细
      formIssues.value = readIssues(error);
      if (!isHandledHttpError(error)) {
        message.error('保存失败，请稍后重试');
      }
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    editing.value = data ?? null;
    formIssues.value = [];
    formApi.updateSchema([
      {
        componentProps: {
          disabled: Boolean(data),
        },
        fieldName: 'key',
      },
    ]);
    if (data) {
      formApi.setValues(buildMetricFormValues(data));
    } else {
      formApi.reset();
      formApi.setValues(buildCreateMetricValues());
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" :title="title">
    <Alert
      v-if="formIssues.length"
      class="mx-4 mb-2"
      show-icon
      type="error"
      message="指标配置未通过校验，请检查下列字段"
    >
      <template #description>
        <ul class="list-disc pl-5">
          <li v-for="issue in formIssues" :key="issue.field">
            {{ FIELD_LABELS[issue.field] ?? issue.field }}：{{ issue.message }}
          </li>
        </ul>
      </template>
    </Alert>
    <Form class="mx-4" />
  </Modal>
</template>
