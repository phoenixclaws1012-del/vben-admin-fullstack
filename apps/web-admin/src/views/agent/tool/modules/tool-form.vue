<script lang="ts" setup>
import type { ToolFormValues } from '../model';

import type { AgentApi } from '#/api/agent';

import { useVbenModal } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { updateTool } from '#/api/agent';
import { message } from '#/utils/message';

import { MODAL_WIDTH } from '../../shared/layout';
import { useToolFormSchema } from '../data';

/**
 * 编辑工具：只改说明与启用状态，工具行为在代码里。
 *
 * 保存成功 emit success，由列表刷新。
 */
const emit = defineEmits<{
  success: [];
}>();

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-1',
    labelWidth: 'auto',
  },
  schema: useToolFormSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Tool>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const data = modalApi.getData();
    if (!data) return;
    const values = (await formApi.getValues()) as ToolFormValues;
    modalApi.lock();
    try {
      await updateTool(data.id, {
        changeNote: values.changeNote?.trim() || '更新工具配置',
        deprecated: values.deprecated,
        description: values.description.trim(),
        enabled: values.enabled,
        owner: values.owner?.trim() || null,
        riskLevel: values.riskLevel,
      });
      message.success('已保存');
      modalApi.close();
      emit('success');
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    if (!data) return;
    formApi.setValues({
      changeNote: '',
      deprecated: data.deprecated,
      description: data.description,
      enabled: data.enabled,
      owner: data.owner ?? '',
      riskLevel: data.riskLevel,
    });
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.md" title="编辑工具">
    <Form class="mx-4" />
  </Modal>
</template>
