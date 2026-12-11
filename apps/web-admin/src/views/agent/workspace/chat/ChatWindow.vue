<script lang="ts" setup>
import type { AgentUIMessage } from '../types';

import type { AgentAttachmentMeta } from '#/api/agent';

import { VbenAvatar } from '@vben/common-ui';
import { Menu, Plus } from '@vben/icons';
import { preferences } from '@vben/preferences';

import { Button, Tooltip } from 'antdv-next';

import ChatComposer from './ChatComposer.vue';
import ChatMessageList from './ChatMessageList.vue';

/**
 * 聊天窗口：头部 / 消息视口 / 底部输入三段式。
 * `min-h-0` + `overflow-hidden`，消息区独立滚动，输入区不被挤走。
 * 纯展示容器：业务状态（请求、会话 CRUD、SSE）留在上层 composable，组件只吃 props / emit。
 */
const props = withDefaults(
  defineProps<{
    agentKey?: string;
    agentName?: string;
    busy: boolean;
    error: null | { message?: string };
    loading: boolean;
    messages: AgentUIMessage[];
    sessionId?: string;
    showNewSession?: boolean;
    stage: string;
  }>(),
  {
    agentKey: '',
    agentName: '',
    sessionId: '',
    showNewSession: true,
  },
);

const emit = defineEmits<{
  approval: [payload: { approved: boolean; id: string }];
  menu: [];
  newSession: [];
  prompt: [text: string];
  resume: [];
  send: [text: string, attachments: AgentAttachmentMeta[]];
  stop: [];
}>();

function onSend(text: string, attachments: AgentAttachmentMeta[]) {
  emit('send', text, attachments);
}

function onStop() {
  emit('stop');
}
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
  >
    <header
      class="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-3"
    >
      <button
        class="flex size-8 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-muted xl:hidden"
        type="button"
        aria-label="打开会话列表"
        @click="emit('menu')"
      >
        <Menu class="size-4" />
      </button>

      <VbenAvatar
        :src="preferences.app.defaultAvatar"
        :alt="agentName || 'Agent'"
        class="size-10 shrink-0"
      />

      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <h2 class="truncate text-base font-medium text-foreground">
            {{ agentName || 'Agent 工作台' }}
          </h2>
          <span
            class="inline-flex shrink-0 items-center gap-1 text-xs"
            :class="busy ? 'text-primary' : 'text-success'"
          >
            <span
              class="size-1.5 rounded-full"
              :class="[busy ? 'animate-pulse bg-primary' : 'bg-success']"
            ></span>
            {{ busy ? '处理中' : '在线' }}
          </span>
        </div>
        <p class="mt-0.5 truncate text-xs text-muted-foreground">
          {{
            agentName
              ? `当前会话由「${agentName}」处理，所有 Agent 共用一个入口；每个请求都有 traceId`
              : '所有已发布 Agent 共用一个入口，按问题自动选择；每个请求都有 traceId'
          }}
        </p>
      </div>

      <Tooltip v-if="showNewSession !== false" title="新会话">
        <button
          class="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted"
          type="button"
          aria-label="新会话"
          @click="emit('newSession')"
        >
          <Plus class="size-4" />
        </button>
      </Tooltip>

      <Button v-if="error" size="small" @click="emit('resume')">
        重新连接
      </Button>
    </header>

    <ChatMessageList
      :busy="busy"
      :error="error"
      :loading="loading"
      :messages="messages"
      :session-id="sessionId"
      :stage="stage"
      @approval="emit('approval', $event)"
      @prompt="emit('prompt', $event)"
    />

    <ChatComposer
      :agent-name="agentName"
      :busy="busy"
      @send="onSend"
      @stop="onStop"
    />
  </section>
</template>
