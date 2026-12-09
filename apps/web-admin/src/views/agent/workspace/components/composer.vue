<script lang="ts" setup>
import { ref } from 'vue';

import { ArrowUp, Square } from '@vben/icons';

import { Button } from 'antdv-next';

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
  <div class="flex items-end gap-2 border-t border-gray-200 bg-white p-3">
    <textarea
      v-model="text"
      class="h-20 flex-1 resize-none rounded border border-gray-200 px-3 py-2 text-sm outline-none focus:border-blue-400"
      placeholder="问点统计问题，例如：本月新增用户按部门分布"
      @keydown="onKeydown"
    ></textarea>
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
