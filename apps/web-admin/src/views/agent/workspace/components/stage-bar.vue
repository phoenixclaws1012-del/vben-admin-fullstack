<script lang="ts" setup>
/**
 * 阶段提示。
 *
 * 来自 `data-stage`，只做展示，不进消息历史。
 */
defineProps<{ label: string }>();
</script>

<template>
  <div class="flex items-center gap-2 text-xs text-gray-500">
    <span class="size-2 animate-pulse rounded-full bg-blue-500"></span>
    {{ label }}
  </div>
</template>
