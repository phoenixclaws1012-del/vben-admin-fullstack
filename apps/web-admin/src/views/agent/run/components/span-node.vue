<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

/**
 * 链路节点。
 *
 * 缩进表示层级，payload 只读折叠成一行；递归渲染子节点。
 */
withDefaults(defineProps<{ depth?: number; span: AgentApi.Span }>(), {
  depth: 0,
});

function duration(span: AgentApi.Span) {
  if (!span.endedAt) return '进行中';
  return `${new Date(span.endedAt).getTime() - new Date(span.startedAt).getTime()}ms`;
}
</script>

<template>
  <div class="space-y-1" :style="{ marginLeft: `${depth * 12}px` }">
    <div
      class="flex items-center gap-2 rounded border border-gray-200 px-3 py-2 text-sm"
    >
      <span class="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
        {{ span.type }}
      </span>
      <span class="font-mono text-xs text-gray-700">{{ span.name }}</span>
      <span class="text-xs text-gray-400">{{ duration(span) }}</span>
    </div>
    <pre
      class="max-h-32 overflow-auto rounded bg-gray-50 px-3 py-1 text-xs whitespace-pre-wrap text-gray-500"
      >{{ JSON.stringify(span.payload) }}</pre>
    <SpanNode
      v-for="child in span.children"
      :key="child.id"
      :depth="depth + 1"
      :span="child"
    />
  </div>
</template>
