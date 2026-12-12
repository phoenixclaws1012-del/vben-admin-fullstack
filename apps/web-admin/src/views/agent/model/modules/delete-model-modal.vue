<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { deleteModel, getModelReferences } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';
import { extractReferenceReferences } from '../model';
import StopConfirmContent from './stop-confirm-content.vue';

/**
 * 删除模型确认。
 *
 * 打开即拉引用明细：有引用时禁用确认按钮；提交遇到 422 时把逐版本清单
 * 交给父组件打开引用抽屉。成功 emit deleted，由列表刷新。
 */
const emit = defineEmits<{
  deleted: [];
  references: [row: AgentApi.Model, refs: AgentApi.ModelReference[]];
}>();

const target = ref<AgentApi.Model | null>(null);
const references = ref<AgentApi.ModelReference[]>([]);
const loaded = ref(true);

const [Modal, modalApi] = useVbenModal<AgentApi.Model | null>({
  async onConfirm() {
    const row = target.value;
    if (!row) return;
    modalApi.lock();
    try {
      await deleteModel(row.id);
      message.success('模型已删除');
      modalApi.close();
      emit('deleted');
    } catch (error) {
      const refs = extractReferenceReferences(error);
      if (refs) {
        // 422：回填服务端逐版本引用清单，保持弹窗打开、列表行不动
        references.value = refs;
        loaded.value = true;
        modalApi.setState({ confirmDisabled: true });
        emit('references', row, refs);
      } else if (!isHandledHttpError(error)) {
        message.error('操作失败，模型未删除');
      }
      // HTTP 错误由拦截器统一弹真实原因；失败不刷新列表
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const row = modalApi.getData() ?? null;
    target.value = row;
    references.value = [];
    loaded.value = false;
    modalApi.setState({ confirmDisabled: true });
    if (!row) return;
    try {
      const refs = await getModelReferences(row.id);
      references.value = refs;
      loaded.value = true;
      modalApi.setState({ confirmDisabled: refs.length > 0 });
    } catch {
      // 无权限或接口异常：允许提交，真实拦截由后端 422 兜底
      loaded.value = false;
      modalApi.setState({ confirmDisabled: false });
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.sm" confirm-text="确认删除" title="删除模型">
    <StopConfirmContent
      action="delete"
      :code="target?.key"
      :loaded="loaded"
      :name="target?.modelId ?? ''"
      :references="references"
      kind="model"
    />
  </Modal>
</template>
