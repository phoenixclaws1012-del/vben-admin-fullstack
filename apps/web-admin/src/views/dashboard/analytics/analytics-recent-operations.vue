<script lang="ts" setup>
import type { DashboardRecentOperation } from '@vben/contracts';

import { actionLabel, moduleLabel } from './labels';

interface Props {
  items: DashboardRecentOperation[];
}

defineProps<Props>();
</script>

<template>
  <div
    v-if="items.length === 0"
    class="flex h-64 items-center justify-center text-sm text-foreground/50"
  >
    暂无数据
  </div>
  <ul v-else class="w-full divide-y divide-border" role="list">
    <li
      v-for="item in items"
      :key="item.id"
      class="flex items-center justify-between gap-3 py-2.5"
    >
      <div class="flex min-w-0 items-center gap-2">
        <span
          :class="item.status === 1 ? 'bg-emerald-500' : 'bg-red-500'"
          class="size-1.5 shrink-0 rounded-full"
        ></span>
        <span class="truncate text-sm">
          {{ moduleLabel(item.module) }} · {{ actionLabel(item.action) }}
        </span>
      </div>
      <div class="flex shrink-0 flex-col items-end">
        <span class="text-xs text-foreground/80">{{
          item.name || item.username
        }}</span>
        <span class="text-xs text-foreground/50">{{
          item.createTime.slice(5, 16)
        }}</span>
      </div>
    </li>
  </ul>
</template>
