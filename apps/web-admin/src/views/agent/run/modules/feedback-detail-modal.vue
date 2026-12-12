<script lang="ts" setup>
import type { AgentFeedbackStatus } from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import { updateFeedbackStatus } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';
import FeedbackEvalModal from './feedback-eval-modal.vue';
import { FEEDBACK_REASON_LABELS, FEEDBACK_STATUS_META } from './feedback-meta';

/**
 * 反馈详情：看当时的问答与用户备注，推进处理状态或转评测。
 *
 * 反馈快照是只读的；处理状态单独更新，不覆盖用户原始评分和备注。
 */
const emit = defineEmits<{ updated: [AgentApi.Feedback] }>();

const { hasAccessByCodes } = useAccess();
const canEditEval = computed(() => hasAccessByCodes(['Agent:Definition:Edit']));

const feedback = ref<AgentApi.Feedback | null>(null);
const updating = ref(false);
const evalModal = ref<InstanceType<typeof FeedbackEvalModal>>();

const [Modal, modalApi] = useVbenModal({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    feedback.value = (modalApi.getData() as AgentApi.Feedback | null) ?? null;
  },
});

async function setStatus(status: AgentFeedbackStatus) {
  const data = feedback.value;
  if (!data || updating.value) return;
  updating.value = true;
  try {
    const next = await updateFeedbackStatus(data.id, { status });
    feedback.value = next;
    emit('updated', next);
    message.success('处理状态已更新');
  } catch (error) {
    if (!isHandledHttpError(error)) message.error('更新失败，请稍后重试');
  } finally {
    updating.value = false;
  }
}

function toEval() {
  if (feedback.value) evalModal.value?.show(feedback.value);
}

async function onEvalCreated() {
  await setStatus('resolved');
}

defineExpose({
  show(row: AgentApi.Feedback) {
    modalApi.setData(row).open();
  },
});
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" title="反馈详情">
    <div v-if="feedback" class="mx-4 flex flex-col gap-4 text-sm">
      <div class="grid grid-cols-2 gap-x-4 gap-y-2">
        <div>
          <span class="text-muted-foreground">Agent：</span>
          {{ feedback.agentKey }} v{{ feedback.agentVersion }}
        </div>
        <div>
          <span class="text-muted-foreground">提交人：</span>
          {{ feedback.userName || feedback.userId }}
        </div>
        <div>
          <span class="text-muted-foreground">评分：</span>
          <Tag :color="feedback.rating === 'up' ? 'green' : 'red'">
            {{ feedback.rating === 'up' ? '有帮助' : '没帮助' }}
          </Tag>
          <span v-if="feedback.reasonCode" class="ml-1">
            {{
              FEEDBACK_REASON_LABELS[feedback.reasonCode] ?? feedback.reasonCode
            }}
          </span>
        </div>
        <div>
          <span class="text-muted-foreground">状态：</span>
          <Tag :color="FEEDBACK_STATUS_META[feedback.status].color">
            {{ FEEDBACK_STATUS_META[feedback.status].label }}
          </Tag>
        </div>
        <div class="col-span-2 break-all text-xs text-muted-foreground">
          Run：{{ feedback.runId }} · {{ feedback.createTime }}
        </div>
      </div>

      <div>
        <div class="mb-1 text-xs font-medium text-muted-foreground">问题</div>
        <p
          class="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/30 p-3"
        >
          {{ feedback.question }}
        </p>
      </div>

      <div>
        <div class="mb-1 text-xs font-medium text-muted-foreground">回答</div>
        <p
          class="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/30 p-3"
        >
          {{ feedback.answer || '无回答（运行失败、已停止或未产出文本）' }}
        </p>
      </div>

      <div v-if="feedback.comment">
        <div class="mb-1 text-xs font-medium text-muted-foreground">
          用户备注
        </div>
        <p
          class="whitespace-pre-wrap break-words rounded-md border border-border bg-muted/30 p-3"
        >
          {{ feedback.comment }}
        </p>
      </div>

      <div class="flex flex-wrap justify-end gap-2">
        <Button v-if="canEditEval" size="small" type="primary" @click="toEval">
          转评测用例
        </Button>
        <Button
          v-if="feedback.status !== 'resolved'"
          :loading="updating"
          size="small"
          @click="setStatus('resolved')"
        >
          标记已处理
        </Button>
        <Button
          v-if="feedback.status !== 'dismissed'"
          :loading="updating"
          size="small"
          @click="setStatus('dismissed')"
        >
          忽略
        </Button>
        <Button
          v-if="feedback.status !== 'open'"
          :loading="updating"
          size="small"
          @click="setStatus('open')"
        >
          重新打开
        </Button>
      </div>
    </div>

    <FeedbackEvalModal ref="evalModal" @created="onEvalCreated" />
  </Modal>
</template>
