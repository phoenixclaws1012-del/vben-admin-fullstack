<script lang="ts" setup>
import { ChevronsDown } from '@vben/icons';

import { Tooltip } from 'antdv-next';

/**
 * 「回到底部」浮动按钮。
 *
 * 用户上滚离开底部时出现，点击平滑滚回消息流底部；
 * 按钮悬浮在滚动区右下角，不挤压消息内容。
 */
const emit = defineEmits<{
  bottomClick: [];
}>();
</script>

<template>
  <Tooltip title="回到底部">
    <button
      class="flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground"
      type="button"
      aria-label="回到底部"
      @click="emit('bottomClick')"
    >
      <ChevronsDown class="size-4" />
    </button>
  </Tooltip>
</template>
