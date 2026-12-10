<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Alert, Button, Empty, Spin } from 'antdv-next';

import { getSessionList } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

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

/** 按 query 上的 sessionId 直达会话：列表命中就带列表里的 Agent 信息；未命中（刚新建、列表未刷新）直接按 sessionId 拉消息。
 *  query 被清理会触发内容区重挂载，此时用模块级句柄里保留的会话 id 兜底恢复，避免重挂载后回到空面板。 */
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
    // 404 / 403 等：拦截器已弹过 HTTP 提示；非 HTTP 再兜底一次，随后回落到默认空会话，不重试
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
