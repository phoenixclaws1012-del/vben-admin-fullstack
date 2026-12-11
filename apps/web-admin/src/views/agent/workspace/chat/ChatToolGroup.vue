<script lang="ts" setup>
import type { ToolGroupBlock } from './model';

import { computed, ref } from 'vue';

import { ChevronDown } from '@vben/icons';

import ToolApproval from '../components/tool-approval.vue';
import ToolCall from '../components/tool-call.vue';

/**
 * 连续工具调用折叠成一个“执行过程 · N 步”，默认收起；
 * 展开后才看到每个 tool 的入参 / 出参与审批。
 */
const props = defineProps<{
  tools: ToolGroupBlock['tools'];
}>();

const emit = defineEmits<{
  approval: [payload: { approved: boolean; id: string }];
}>();

const open = ref(false);
const count = computed(() => props.tools.length);
</script>

<template>
  <div class="rounded-xl border border-border bg-card">
    <button
      class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      type="button"
      @click="open = !open"
    >
      <span class="text-xs font-medium text-foreground">
        执行过程 · {{ count }} 步
      </span>
      <span class="flex items-center gap-1 text-xs text-muted-foreground">
        <ChevronDown
          class="size-4 transition-transform"
          :class="{ 'rotate-180': open }"
        />
      </span>
    </button>

    <div v-if="open" class="space-y-2 border-t border-border px-3 py-2">
      <div v-for="(tool, index) in tools" :key="`${tool.name}-${index}`">
        <ToolCall
          :error-text="tool.errorText"
          :input="tool.input"
          :name="tool.name"
          :output="tool.output"
          :state="tool.state"
        />
        <ToolApproval
          v-if="tool.state === 'approval-requested' && tool.approvalId"
          :approval-id="tool.approvalId"
          :tool-name="tool.name"
          @respond="emit('approval', $event)"
        />
      </div>
    </div>
  </div>
</template>
