<script lang="ts" setup>
import { ref } from 'vue';

import { ArrowUp, Square } from '@vben/icons';

import { Button, TextArea } from 'antdv-next';

/**
 * 输入框。
 *
 * Enter 发送、Shift+Enter 换行；生成中把发送换成停止，
 * 停止走服务端 stop 接口，不是单纯断流。
 */
const props = defineProps<{ busy: boolean }>();

const emit = defineEmits<{
  send: [text: string];
  stop: [];
}>();

const text = ref('');

function submit() {
  const value = text.value.trim();
  if (!value || props.busy) return;
  emit('send', value);
  text.value = '';
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <div class="flex items-end gap-2 border-t border-border bg-card p-3">
    <TextArea
      v-model:value="text"
      :auto-size="{ maxRows: 6, minRows: 2 }"
      class="min-w-0 flex-1"
      placeholder="问一个业务问题，工作台会自动选择合适的 Agent"
      @keydown="onKeydown"
    />
    <Button v-if="busy" danger type="primary" @click="emit('stop')">
      <Square class="size-4" />
      停止
    </Button>
    <Button v-else :disabled="!text.trim()" type="primary" @click="submit">
      <ArrowUp class="size-4" />
      发送
    </Button>
  </div>
</template>
