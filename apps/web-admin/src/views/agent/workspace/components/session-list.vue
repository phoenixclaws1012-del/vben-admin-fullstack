<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { Button } from 'antdv-next';

/**
 * 会话列表。
 *
 * 只展示标题与时间；数据由工作台按用户拉取，切换时重新载入消息。
 */
defineProps<{
  activeId?: string;
  loading?: boolean;
  sessions: AgentApi.Session[];
}>();

const emit = defineEmits<{
  create: [];
  refresh: [];
  select: [session: AgentApi.Session];
}>();

function formatTime(value: string) {
  return value ? value.slice(5, 16).replace('T', ' ') : '';
}
</script>

<template>
  <aside class="flex h-full w-60 flex-col border-r border-gray-200 bg-gray-50">
    <div class="p-3">
      <Button block type="primary" @click="emit('create')">新会话</Button>
    </div>
    <div class="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
      <button
        v-for="item in sessions"
        :key="item.id"
        class="w-full rounded px-3 py-2 text-left text-sm"
        :class="
          item.id === activeId
            ? 'bg-blue-100 text-blue-700'
            : 'text-gray-700 hover:bg-gray-100'
        "
        type="button"
        @click="emit('select', item)"
      >
        <div class="truncate">{{ item.title }}</div>
        <div
          class="mt-1 flex items-center justify-between gap-2 text-xs text-gray-400"
        >
          <span class="truncate">
            {{ item.agentName || item.agentKey }}
          </span>
          <span class="shrink-0">{{ formatTime(item.lastActiveAt) }}</span>
        </div>
      </button>
      <p
        v-if="!sessions.length"
        class="px-3 py-6 text-center text-xs text-gray-400"
      >
        还没有会话
      </p>
    </div>
    <div class="border-t border-gray-200 p-2">
      <Button block size="small" type="text" @click="emit('refresh')">
        刷新
      </Button>
    </div>
  </aside>
</template>
