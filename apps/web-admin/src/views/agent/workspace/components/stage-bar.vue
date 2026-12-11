<script lang="ts" setup>
/**
 * 阶段提示（轻量 pill）。
 *
 * 来自 `data-stage`，只做展示，不进消息历史。
 */
defineProps<{ label: string }>();
</script>

<template>
  <div class="flex px-4 py-1">
    <span
      class="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground"
    >
      <span class="size-1.5 animate-pulse rounded-full bg-primary"></span>
      {{ label }}
    </span>
  </div>
</template>
