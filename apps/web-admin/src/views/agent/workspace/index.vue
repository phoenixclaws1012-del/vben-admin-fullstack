<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { onMounted, ref, watch } from 'vue';

import { Alert, Button, Empty, Spin } from 'antdv-next';

import { getSessionList } from '#/api/agent';

import Composer from './components/composer.vue';
import MessageItem from './components/message-item.vue';
import SessionList from './components/session-list.vue';
import StageBar from './components/stage-bar.vue';
import { useAgentChat } from './use-agent-chat';

/**
 * Agent 工作台。
 *
 * 左侧会话、右侧对话；消息流由 `useChat` 驱动，
 * 阶段提示来自 data-stage，artifact 由 data-artifact 渲染。
 */
const sessions = ref<AgentApi.Session[]>([]);
const sessionsLoading = ref(false);

const {
  addToolApprovalResponse,
  agentName,
  busy,
  error,
  loading,
  messages,
  newSession,
  openSession,
  resume,
  send,
  sessionId,
  stage,
  status,
  stop,
} = useAgentChat();

async function loadSessions() {
  sessionsLoading.value = true;
  try {
    const result = await getSessionList({ page: 1, pageSize: 50 });
    sessions.value = result.items;
  } finally {
    sessionsLoading.value = false;
  }
}

onMounted(loadSessions);

// 一轮生成结束后刷新列表，新会话才有标题
watch(status, (value, previous) => {
  if (value === 'ready' && previous !== 'ready') void loadSessions();
});

async function onSelect(session: AgentApi.Session) {
  await openSession(session.id, {
    agentKey: session.agentKey,
    agentName: session.agentName,
  });
}

function onCreate() {
  newSession();
}

async function onSend(text: string) {
  await send(text);
}

function onApproval(payload: { approved: boolean; id: string }) {
  void addToolApprovalResponse(payload);
}
</script>

<template>
  <div class="flex h-full bg-background">
    <SessionList
      :active-id="sessionId"
      :loading="sessionsLoading"
      :sessions="sessions"
      @create="onCreate"
      @refresh="loadSessions"
      @select="onSelect"
    />

    <section class="flex min-w-0 flex-1 flex-col bg-background">
      <header
        class="flex items-center justify-between gap-2 border-b border-border bg-card px-4 py-3"
      >
        <div class="min-w-0">
          <h2 class="truncate text-base font-medium text-foreground">
            {{ agentName || 'Agent 工作台' }}
          </h2>
          <p class="mt-0.5 text-xs text-muted-foreground">
            {{
              agentName
                ? `当前会话由「${agentName}」处理，所有 Agent 共用一个入口；每个请求都有 traceId`
                : '所有已发布 Agent 共用一个入口，按问题自动选择；每个请求都有 traceId'
            }}
          </p>
        </div>
        <Button v-if="error" size="small" @click="resume">重新连接</Button>
      </header>

      <div class="flex-1 space-y-4 overflow-y-auto p-4">
        <Empty
          v-if="!messages.length && !loading"
          description="问一个业务问题开始，工作台会自动选择合适的 Agent"
        />
        <Spin v-if="loading" />
        <MessageItem
          v-for="message in messages"
          :key="message.id"
          :message="message"
          @approval="onApproval"
        />
        <StageBar v-if="busy && stage" :label="stage" />
        <Alert
          v-if="error"
          :message="error.message || '当前不可用，请稍后再试'"
          show-icon
          type="error"
        />
      </div>

      <Composer :busy="busy" @send="onSend" @stop="stop" />
    </section>
  </div>
</template>
