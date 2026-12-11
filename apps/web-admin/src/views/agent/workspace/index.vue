<script lang="ts" setup>
import type { AgentApi, AgentAttachmentMeta } from '#/api/agent';

import { nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { getSessionList } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import ChatWindow from './chat/ChatWindow.vue';
import SessionList from './components/session-list.vue';
import { useAgentChat } from './use-agent-chat';

/**
 * Agent 工作台。
 *
 * 左侧会话列表、右侧对话窗口；消息流由 `useAgentChat` 驱动，
 * 对话 UI 收敛到 `chat/ChatWindow.vue`，本页只保留会话 CRUD 与路由直达。
 */
const sessions = ref<AgentApi.Session[]>([]);
const sessionsLoading = ref(false);
const drawerOpen = ref(false);

const {
  activeSessionHolder,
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

const route = useRoute();
const router = useRouter();

async function loadSessions() {
  sessionsLoading.value = true;
  try {
    const result = await getSessionList({ page: 1, pageSize: 50 });
    sessions.value = result.items;
  } finally {
    sessionsLoading.value = false;
  }
}

/** 非 HTTP 异常兜底：HTTP 错误的可读原因已由请求拦截器统一弹出 */
function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
}

/** 清掉 URL 上的 sessionId，避免刷新或再次进入时重复触发直达 */
function clearSessionQuery() {
  const restQuery = { ...route.query };
  delete restQuery.sessionId;
  void router.replace({ query: restQuery });
}

/** 按 query 上的 sessionId 直达会话：列表命中就带列表里的 Agent 信息；未命中直接按 sessionId 拉消息。 */
async function openSessionFromQuery(fallbackId?: string) {
  const querySessionId =
    typeof route.query.sessionId === 'string'
      ? route.query.sessionId.trim()
      : '';
  const targetId = querySessionId || fallbackId;
  if (!targetId) {
    clearSessionQuery();
    return;
  }

  const matched = sessions.value.find((item) => item.id === targetId);
  const agent = matched
    ? { agentKey: matched.agentKey, agentName: matched.agentName }
    : {
        agentKey: activeSessionHolder.agentKey,
        agentName: activeSessionHolder.agentName,
      };
  try {
    await openSession(targetId, agent);
  } catch (error) {
    if (!isHandledHttpError(error)) message.error(readErrorMessage(error));
    newSession();
  } finally {
    clearSessionQuery();
  }
}

onMounted(async () => {
  await loadSessions().catch(() => {
    sessions.value = [];
  });
  await openSessionFromQuery(activeSessionHolder.sessionId);
});

// 一轮生成结束后刷新列表，新会话才有标题
watch(status, (value, previous) => {
  if (value === 'ready' && previous !== 'ready') void loadSessions();
});

async function onSelect(session: AgentApi.Session) {
  drawerOpen.value = false;
  await openSession(session.id, {
    agentKey: session.agentKey,
    agentName: session.agentName,
  });
}

function onCreate() {
  drawerOpen.value = false;
  newSession();
}

async function onSend(text: string, attachments: AgentAttachmentMeta[] = []) {
  await send(text, attachments);
}

function onPrompt(text: string) {
  drawerOpen.value = false;
  void onSend(text);
}

function onApproval(payload: { approved: boolean; id: string }) {
  void addToolApprovalResponse(payload);
}

function onMenu() {
  drawerOpen.value = true;
}

async function onResume() {
  await nextTick();
  void resume();
}
</script>

<template>
  <div class="flex h-full bg-background">
    <SessionList
      :active-id="sessionId"
      :loading="sessionsLoading"
      :mobile-open="drawerOpen"
      :sessions="sessions"
      @close="drawerOpen = false"
      @create="onCreate"
      @select="onSelect"
    />

    <ChatWindow
      :agent-name="agentName"
      :busy="busy"
      :error="error ? { message: error.message } : null"
      :loading="loading"
      :messages="messages"
      :session-id="sessionId"
      :stage="stage"
      @approval="onApproval"
      @menu="onMenu"
      @new-session="onCreate"
      @prompt="onPrompt"
      @resume="onResume"
      @send="onSend"
      @stop="stop"
    />
  </div>
</template>
