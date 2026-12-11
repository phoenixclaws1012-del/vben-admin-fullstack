<script lang="ts" setup>
import { computed, ref } from 'vue';

import { ChevronDown } from '@vben/icons';

import AgentJsonViewer from '../../shared/agent-json-viewer.vue';

/**
 * 工具调用展示（紧凑卡片）。
 *
 * 入参/出参默认折叠，只露工具名与状态；
 * 状态文案与 AI SDK 的 tool part state 一一对应。
 */
const props = defineProps<{
  errorText?: string;
  input?: unknown;
  name: string;
  output?: unknown;
  state: string;
}>();

const open = ref(false);

const label = computed(() => {
  const map: Record<string, string> = {
    'approval-requested': '待确认',
    'approval-responded': '已确认',
    'input-available': '运行中',
    'input-streaming': '准备中',
    'output-available': '已完成',
    'output-denied': '已拒绝',
    'output-error': '失败',
  };
  return map[props.state] ?? props.state;
});

/** 状态对应的语义色，不写死灰度或 hex */
const stateTone = computed(() => {
  if (props.state === 'output-error' || props.state === 'output-denied')
    return 'text-destructive';
  if (props.state === 'output-available') return 'text-success';
  if (props.state === 'approval-requested') return 'text-warning';
  return 'text-muted-foreground';
});
</script>

<template>
  <div class="rounded-xl border border-border bg-card">
    <button
      class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      type="button"
      @click="open = !open"
    >
      <span class="min-w-0 truncate font-mono text-xs text-foreground">{{
        name
      }}</span>
      <span class="flex shrink-0 items-center gap-2 text-xs" :class="stateTone">
        {{ label }}
        <ChevronDown
          class="size-4 transition-transform"
          :class="{ 'rotate-180': open }"
        />
      </span>
    </button>
    <div v-if="open" class="space-y-2 border-t border-border px-3 py-2">
      <div v-if="input !== undefined">
        <div class="mb-1 text-xs text-muted-foreground">入参</div>
        <AgentJsonViewer :value="input" />
      </div>
      <div v-if="output !== undefined">
        <div class="mb-1 text-xs text-muted-foreground">出参</div>
        <AgentJsonViewer :value="output" />
      </div>
      <p
        v-if="errorText"
        class="whitespace-pre-wrap break-words text-xs text-destructive"
      >
        {{ errorText }}
      </p>
    </div>
  </div>
</template>
