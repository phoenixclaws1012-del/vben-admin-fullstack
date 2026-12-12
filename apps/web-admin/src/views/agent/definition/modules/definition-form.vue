<script lang="ts" setup>
import type { DefinitionFormData, DefinitionFormValues } from '../model';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Modal as AntModal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import {
  createDefinition,
  getModelList,
  getToolList,
  updateDefinition,
} from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';
import { useDefinitionFormSchema } from '../data';
import {
  buildCopyFormValues,
  buildCreateFormValues,
  buildDefinitionFormValues,
  buildModelOptions,
  buildPayload,
  buildToolOptions,
  getFormTitle,
  readErrorMessage,
} from '../model';

/**
 * 新增 / 编辑 / 复制 Agent 定义。
 *
 * 只负责表单与提交；保存成功后 emit success，由列表页刷新。
 * 打开方式：父组件 `modalApi.setData({ definition, copyOf }).open()`，
 * definition 为 null 表示新增，copyOf 非空表示复制为草稿。
 */
const emit = defineEmits<{
  success: [];
}>();

const formData = ref<DefinitionFormData>({ copyOf: null, definition: null });
const title = computed(() => getFormTitle(formData.value));

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2 md:col-span-1',
    labelWidth: 'auto',
  },
  schema: useDefinitionFormSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2 gap-x-4',
});

const [Modal, modalApi] = useVbenModal<DefinitionFormData | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const { copyOf, definition } = formData.value;
    const values = (await formApi.getValues()) as DefinitionFormValues;
    const payload = buildPayload(values);

    const persist = async () => {
      modalApi.lock();
      try {
        let saved: AgentApi.Definition;
        if (copyOf) {
          saved = await createDefinition({
            ...payload,
            key: values.key.trim(),
          });
        } else if (definition) {
          saved = await updateDefinition(definition.id, payload);
        } else {
          saved = await createDefinition({
            ...payload,
            key: values.key.trim(),
          });
        }
        if (copyOf) {
          message.success('已创建草稿副本');
        } else if (definition?.status === 'published') {
          message.success(
            `已派生 v${saved.version} 草稿，线上 v${definition.version} 保持不变`,
          );
        } else {
          message.success(definition ? '草稿已保存' : '已新增草稿');
        }
        modalApi.close();
        emit('success');
      } catch (error) {
        // HTTP 错误已由请求拦截器弹出后端可读原因；这里只兜底非 HTTP 异常
        if (!isHandledHttpError(error)) {
          message.error(readErrorMessage(error));
        }
      } finally {
        modalApi.lock(false);
      }
    };

    // 编辑线上版本：提交前明确告知会派生新草稿，不影响当前生效配置
    if (definition && definition.status === 'published') {
      AntModal.confirm({
        title: '派生新草稿版本',
        content: `将基于线上 v${definition.version} 派生一个新草稿；线上版本保持不变，草稿发布前不会生效。`,
        okText: '继续保存',
        onOk: async () => {
          await persist();
        },
      });
    } else {
      await persist();
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    const definition = data?.definition ?? null;
    const copyOf = data?.copyOf ?? null;
    formData.value = { copyOf, definition };

    const [models, tools] = await Promise.all([getModelList(), getToolList()]);
    const modelOptions = buildModelOptions(models);
    const toolOptions = buildToolOptions(tools);
    formApi.updateSchema([
      {
        componentProps: {
          disabled: Boolean(definition) && !copyOf,
        },
        fieldName: 'key',
      },
      {
        componentProps: { options: modelOptions },
        fieldName: 'model',
      },
      {
        componentProps: { options: modelOptions },
        fieldName: 'fallbackModel',
      },
      {
        componentProps: { options: toolOptions },
        fieldName: 'tools',
      },
    ]);

    if (copyOf) {
      formApi.setValues(buildCopyFormValues(copyOf));
    } else if (definition) {
      formApi.setValues(buildDefinitionFormValues(definition));
    } else {
      formApi.reset();
      formApi.setValues(buildCreateFormValues());
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" :title="title">
    <Alert
      v-if="formData.definition?.status === 'published'"
      class="mb-3"
      show-icon
      type="info"
    >
      <template #description>
        保存后将基于线上 v{{ formData.definition.version }}
        派生一个新草稿，线上版本不受影响。
      </template>
    </Alert>
    <Form class="mx-4" />
  </Modal>
</template>
