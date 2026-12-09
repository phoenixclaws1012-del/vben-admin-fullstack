<script lang="ts" setup>
import { computed, ref } from 'vue';

import { ChevronDown } from '@vben/icons';

/**
 * 工具调用展示。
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

const detail = computed(() => {
  const parts: string[] = [];
  if (props.input !== undefined) {
    parts.push(`入参：${JSON.stringify(props.input)}`);
  }
  if (props.output !== undefined) {
    parts.push(`出参：${JSON.stringify(props.output)}`);
  }
  if (props.errorText) parts.push(`错误：${props.errorText}`);
  return parts.join('\n');
});
</script>

<template>
  <div class="rounded border border-gray-200 bg-white text-sm">
    <button
      class="flex w-full items-center justify-between px-3 py-2 text-left"
      type="button"
      @click="open = !open"
    >
      <span class="font-mono text-xs text-gray-700">{{ name }}</span>
      <span class="flex items-center gap-2 text-xs text-gray-400">
        {{ label }}
        <ChevronDown
          class="size-4 transition-transform"
          :class="{ 'rotate-180': open }"
        />
      </span>
    </button>
    <pre
      v-if="open && detail"
      class="max-h-64 overflow-auto border-t border-gray-100 bg-gray-50 px-3 py-2 text-xs whitespace-pre-wrap text-gray-600"
      >{{ detail }}</pre>
  </div>
</template>
