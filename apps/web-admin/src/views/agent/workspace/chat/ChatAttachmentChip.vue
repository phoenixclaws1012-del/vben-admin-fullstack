<script lang="ts" setup>
import type { AgentAttachmentMeta } from '#/api/agent';

import { formatSize } from './model';

/**
 * 附件 chip：图片缩略 / 文档图标、文件名、大小、移除按钮。
 * 展示组件只吃 props / emit，不上传、不落库。
 */
const props = withDefaults(
  defineProps<{
    meta: AgentAttachmentMeta;
    removable?: boolean;
  }>(),
  { removable: true },
);

const emit = defineEmits<{
  remove: [id: string];
}>();

function onRemove() {
  emit('remove', props.meta.id);
}
</script>

<template>
  <span
    class="inline-flex max-w-[220px] items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs"
  >
    <span
      class="inline-flex size-2 shrink-0 rounded-full"
      :class="meta.kind === 'image' ? 'bg-primary' : 'bg-success'"
    ></span>
    <span class="max-w-[140px] truncate">{{ meta.name }}</span>
    <span class="shrink-0 text-muted-foreground">{{
      formatSize(meta.size)
    }}</span>
    <button
      v-if="removable !== false"
      class="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
      type="button"
      aria-label="移除附件"
      @click="onRemove"
    >
      ×
    </button>
  </span>
</template>
