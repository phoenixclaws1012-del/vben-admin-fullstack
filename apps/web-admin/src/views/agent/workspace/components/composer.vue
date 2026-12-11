<script lang="ts" setup>
import { computed, ref } from 'vue';

import { ArrowUp, Link2, Square } from '@vben/icons';

import { TextArea, Tooltip } from 'antdv-next';

/**
 * 输入框（Sender 风格）。
 *
 * Enter 发送、Shift+Enter 换行；生成中把发送换成停止，
 * 停止走服务端 stop 接口，不是单纯断流。
 * 附件暂未接入上传能力，按钮禁用并给出提示，不放假入口。
 */
const props = defineProps<{ busy: boolean }>();

const emit = defineEmits<{
  send: [text: string];
  stop: [];
}>();

const text = ref('');

const canSend = computed(() => text.value.trim().length > 0 && !props.busy);

function submit() {
  const value = text.value.trim();
  if (!value || props.busy) return;
  emit('send', value);
  text.value = '';
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <div class="border-t border-border bg-card px-4 py-3">
    <div
      class="flex items-end gap-2 rounded-2xl border border-border bg-card px-3 py-2 transition-shadow focus-within:ring-2 focus-within:ring-primary/20"
    >
      <Tooltip title="暂不支持附件上传">
        <button
          class="mb-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          aria-label="附件"
          disabled
        >
          <Link2 class="size-4" />
        </button>
      </Tooltip>

      <TextArea
        v-model:value="text"
        :auto-size="{ maxRows: 6, minRows: 1 }"
        :bordered="false"
        class="min-w-0 flex-1 bg-transparent"
        placeholder="问一个业务问题，工作台会自动选择合适的 Agent"
        @keydown="onKeydown"
      />

      <button
        v-if="busy"
        class="mb-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition-colors hover:bg-destructive/90"
        type="button"
        aria-label="停止生成"
        @click="emit('stop')"
      >
        <Square class="size-4" />
      </button>
      <button
        v-else
        class="mb-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        aria-label="发送"
        :disabled="!canSend"
        @click="submit"
      >
        <ArrowUp class="size-4" />
      </button>
    </div>

    <div
      class="mt-2 flex items-center justify-between px-1 text-xs text-muted-foreground"
    >
      <span>Enter 发送 · Shift+Enter 换行</span>
      <span>{{ text.length }} 字</span>
    </div>
  </div>
</template>
