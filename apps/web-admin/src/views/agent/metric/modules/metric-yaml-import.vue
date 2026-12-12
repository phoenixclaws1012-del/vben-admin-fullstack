<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Button, Checkbox, Tag, TextArea } from 'antdv-next';

import { importMetricYaml } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';

/**
 * YAML 导入指标。
 *
 * 默认只做校验，确认没问题后再写入；同名指标需要显式勾选覆盖。
 * 校验与写入都由后端完成，前端不解析口径，避免两套规则漂移。
 */
const emit = defineEmits<{ success: [] }>();

const content = ref('');
const overwrite = ref(false);
const busy = ref(false);
const result = ref<AgentApi.MetricImportResult | null>(null);
const fileInput = ref<HTMLInputElement>();

const summary = computed(() => {
  if (!result.value) return '';
  const { created, skipped, total, updated } = result.value;
  return `共 ${total} 条：新增 ${created}，更新 ${updated}，跳过 ${skipped}`;
});

const [Modal, modalApi] = useVbenModal({
  confirmText: '导入',
  async onConfirm() {
    await run(false);
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    content.value = '';
    overwrite.value = false;
    result.value = null;
  },
});

async function run(dryRun: boolean) {
  if (busy.value) return;
  if (!content.value.trim()) {
    message.warning('请先粘贴 YAML 或选择文件');
    return;
  }
  busy.value = true;
  modalApi.lock();
  try {
    const data = await importMetricYaml(content.value, {
      dryRun,
      overwrite: overwrite.value,
    });
    result.value = data;
    if (data.issues.length > 0) {
      message.warning(
        dryRun ? '校验发现问题，请按下方提示修改' : '导入未执行，请先处理问题',
      );
      return;
    }
    if (dryRun) {
      message.success('校验通过，可以导入');
      return;
    }
    message.success(`导入完成：${summary.value}`);
    modalApi.close();
    emit('success');
  } catch (error) {
    if (!isHandledHttpError(error)) {
      message.error(dryRun ? '校验失败' : '导入失败');
    }
  } finally {
    busy.value = false;
    modalApi.lock(false);
  }
}

function onPickFile() {
  fileInput.value?.click();
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    message.warning('文件超过 1 MB');
    input.value = '';
    return;
  }
  content.value = await file.text();
  result.value = null;
  input.value = '';
}
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" title="导入指标 YAML">
    <div class="space-y-3 px-4 pb-2 text-sm">
      <Alert
        show-icon
        type="info"
        message="导入前先校验；范围策略仍由服务端按表决定，YAML 里的 scope 字段会被忽略。"
      />
      <div class="flex items-center gap-2">
        <Button size="small" @click="onPickFile">选择 YAML 文件</Button>
        <span class="text-xs text-muted-foreground">上限 1 MB / 200 条</span>
        <input
          ref="fileInput"
          accept=".yaml,.yml,text/yaml"
          class="hidden"
          type="file"
          @change="onFileChange"
        />
      </div>
      <TextArea
        v-model:value="content"
        :rows="14"
        placeholder="粘贴导出的 metrics YAML，或点击上方选择文件"
      />
      <div class="flex items-center justify-between gap-3">
        <Checkbox v-model:checked="overwrite">覆盖同名指标</Checkbox>
        <Button :loading="busy" size="small" @click="run(true)">
          先校验
        </Button>
      </div>

      <div v-if="result" class="space-y-2">
        <Alert
          :type="result.issues.length > 0 ? 'warning' : 'success'"
          :message="`${result.dryRun ? '校验' : '导入'}结果：${summary}`"
          show-icon
        />
        <div
          v-if="result.issues.length > 0"
          class="max-h-48 space-y-1 overflow-auto rounded border border-border/60 p-2"
        >
          <div
            v-for="(issue, index) in result.issues"
            :key="`${issue.key}-${issue.field ?? ''}-${index}`"
            class="text-xs"
          >
            <Tag color="red">{{ issue.key }}</Tag>
            <span v-if="issue.field" class="text-muted-foreground">{{ issue.field }}：</span>
            {{ issue.message }}
          </div>
        </div>
      </div>
    </div>
  </Modal>
</template>
