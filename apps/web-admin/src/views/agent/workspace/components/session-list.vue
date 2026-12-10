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
  <aside
    class="flex h-full w-40 flex-col border-r border-border bg-muted md:w-60"
  >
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
            ? 'bg-accent text-accent-foreground'
            : 'text-foreground hover:bg-accent/50'
        "
        type="button"
        @click="emit('select', item)"
      >
        <div class="truncate">{{ item.title }}</div>
        <div
          class="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground"
        >
          <span class="truncate">
            {{ item.agentName || item.agentKey }}
          </span>
          <span class="shrink-0">{{ formatTime(item.lastActiveAt) }}</span>
        </div>
      </button>
      <p
        v-if="!sessions.length"
        class="px-3 py-6 text-center text-xs text-muted-foreground"
      >
        还没有会话
      </p>
    </div>
    <div class="border-t border-border p-2">
      <Button block size="small" type="text" @click="emit('refresh')">
        刷新
      </Button>
    </div>
  </aside>
</template>
