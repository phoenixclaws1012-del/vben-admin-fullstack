<script lang="ts" setup>
import type { AgentApi, AgentAttachmentMeta } from '#/api/agent';

import { nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { VbenAvatar } from '@vben/common-ui';
import { Menu, Plus } from '@vben/icons';
import { preferences } from '@vben/preferences';

import { Alert, Button, Spin, Tooltip } from 'antdv-next';

import { getSessionList } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import Composer from './components/composer.vue';
import EmptyState from './components/empty-state.vue';
import MessageItem from './components/message-item.vue';
import ScrollToBottom from './components/scroll-to-bottom.vue';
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

const scrollRef = ref<HTMLDivElement>();
const nearBottom = ref(true);
const SCROLL_THRESHOLD = 80;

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

async function scrollToBottom(smooth = true) {
  await nextTick();
  const el = scrollRef.value;
  if (!el) return;
  el.scrollTo({
    top: el.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto',
  });
}

function onScroll() {
  const el = scrollRef.value;
  if (!el) return;
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
  nearBottom.value = distance < SCROLL_THRESHOLD;
}

// 新消息到达时，仅当用户已接近底部才跟随滚动，避免打断上滚阅读
watch(
  () => messages.value.length,
  async () => {
    if (nearBottom.value) await scrollToBottom(false);
  },
);

watch(busy, async (value, previous) => {
  if (value && !previous && nearBottom.value) await scrollToBottom(false);
});

const showFloat = () => !nearBottom.value && messages.value.length > 0;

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

    <section class="flex min-w-0 flex-1 flex-col bg-background">
      <header
        class="flex items-center gap-3 border-b border-border bg-card px-4 py-3"
      >
        <button
          class="flex size-8 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-muted xl:hidden"
          type="button"
          aria-label="打开会话列表"
          @click="drawerOpen = true"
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

        <Tooltip title="新会话">
          <button
            class="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted"
            type="button"
            aria-label="新会话"
            @click="onCreate"
          >
            <Plus class="size-4" />
          </button>
        </Tooltip>

        <Button v-if="error" size="small" @click="resume">重新连接</Button>
      </header>

      <div
        ref="scrollRef"
        class="relative flex-1 overflow-y-auto"
        @scroll="onScroll"
      >
        <EmptyState v-if="!messages.length && !loading" @select="onPrompt" />

        <div v-else class="w-full space-y-4 px-4 py-4 xl:px-6">
          <div v-if="loading" class="flex justify-center py-6">
            <Spin />
          </div>

          <MessageItem
            v-for="msg in messages"
            :key="msg.id"
            :message="msg"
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

        <div v-if="showFloat()" class="absolute bottom-4 right-4">
          <ScrollToBottom @bottom-click="scrollToBottom" />
        </div>
      </div>

      <Composer :busy="busy" @send="onSend" @stop="stop" />
    </section>
  </div>
</template>
