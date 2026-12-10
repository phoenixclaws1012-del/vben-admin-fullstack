<script lang="ts" setup>
/**
 * 阶段提示。
 *
 * 来自 `data-stage`，只做展示，不进消息历史。
 */
defineProps<{ label: string }>();
</script>

<template>
  <div class="flex items-center gap-2 text-xs text-muted-foreground">
    <span class="size-2 animate-pulse rounded-full bg-primary"></span>
    {{ label }}
  </div>
</template>
