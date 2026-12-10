<script lang="ts" setup>
import { computed } from 'vue';

import { VxeButton } from 'vxe-pc-ui';

import { message } from '#/utils/message';

const props = defineProps<{
  emptyText?: string;
  title: string;
  schema: null | Record<string, unknown> | undefined;
}>();

const json = computed(() => {
  if (!props.schema || Object.keys(props.schema).length === 0) return '';
  return JSON.stringify(props.schema, null, 2);
});

async function onCopy() {
  if (!json.value) return;
  try {
    await navigator.clipboard.writeText(json.value);
    message.success(`已复制${props.title}`);
  } catch {
    message.error('复制失败，请手动复制');
  }
}
</script>

<template>
  <div class="rounded-md border p-3">
    <div class="mb-2 flex items-center justify-between">
      <span class="text-sm font-medium">{{ title }}</span>
      <VxeButton
        v-if="json"
        circle
        icon="vxe-icon-copy"
        title="复制 JSON"
        @click="onCopy"
      />
    </div>
    <pre
      v-if="json"
      class="max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono text-xs leading-5"
      >{{ json }}</pre>
    <p v-else class="text-xs text-foreground/40">
      {{ emptyText ?? '无参数声明' }}
    </p>
  </div>
</template>
