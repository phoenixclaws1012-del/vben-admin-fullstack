<script lang="ts" setup>
import type { AgentUIMessage } from '../types';

import { ref, watch } from 'vue';

import { Alert, Spin } from 'antdv-next';

import EmptyState from '../components/empty-state.vue';
import ScrollToBottom from '../components/scroll-to-bottom.vue';
import StageBar from '../components/stage-bar.vue';
import ChatMessage from './ChatMessage.vue';
import { useChatScroll } from './use-chat-scroll';

/**
 * 消息列表：日期分隔占位、消息流、流式占位、错误提示、回到底部锚点。
 * 滚动跟随由 `use-chat-scroll` 驱动，深层 watch messages parts，不只看长度。
 */
const props = defineProps<{
  busy: boolean;
  error: null | { message?: string };
  loading: boolean;
  messages: AgentUIMessage[];
  sessionId?: string;
  stage: string;
}>();

const emit = defineEmits<{
  approval: [payload: { approved: boolean; id: string }];
  prompt: [text: string];
}>();

const containerRef = ref<HTMLDivElement | null>(null);
const { followOnChange, nearBottom, onScroll, resetFollow, scrollToBottom } =
  useChatScroll({ containerRef });

// 消息深层变化（流式 text / artifact 增长）时按跟随状态贴底
followOnChange(() => props.messages);

// 切换会话 / 打开历史：重置跟随并滚到底（immediate 覆盖首次进入）
watch(
  () => props.sessionId,
  () => resetFollow(),
  { immediate: true },
);

const showFloat = () => !nearBottom.value && props.messages.length > 0;

function onPrompt(text: string) {
  emit('prompt', text);
}
</script>

<template>
  <div
    ref="containerRef"
    class="relative min-h-0 flex-1 overflow-y-auto"
    @scroll="onScroll"
  >
    <EmptyState v-if="!messages.length && !loading" @select="onPrompt" />

    <div v-else class="w-full space-y-4 px-4 py-4 xl:px-6">
      <div v-if="loading" class="flex justify-center py-6">
        <Spin />
      </div>

      <ChatMessage
        v-for="msg in messages"
        :key="msg.id"
        :message="msg"
        @approval="emit('approval', $event)"
      />

      <StageBar v-if="busy && stage" :label="stage" />

      <Alert
        v-if="error"
        :message="error.message || '当前不可用，请稍后再试'"
        show-icon
        type="error"
      />
    </div>

    <div v-if="showFloat()" class="absolute bottom-4 right-4">
      <ScrollToBottom @bottom-click="scrollToBottom(true)" />
    </div>
  </div>
</template>
