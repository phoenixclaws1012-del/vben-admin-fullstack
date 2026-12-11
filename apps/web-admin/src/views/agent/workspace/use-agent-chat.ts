import type { AgentUIMessage } from './types';

import type { AgentAttachmentMeta } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccessStore } from '@vben/stores';

import { useChat } from '@ai-sdk/vue';
import { DefaultChatTransport } from 'ai';

import { getSessionMessages, stopAgent } from '#/api/agent';

/**
 * 工作台会话状态。
 *
 * 用 AI SDK 的 `useChat` + `DefaultChatTransport`：
 * - `data-stage` 只在流里出现，转成阶段提示；
 * - `data-artifact` 会持久化进消息 parts，刷新后仍能渲染；
 * - 续流走 transport 的 `prepareReconnectToStreamRequest`，指向服务端 resume 接口；
 * - 停止先请求服务端 stop，再本地中断，避免只断连接、模型还在跑。
 */
/**
 * 跨重挂载保留当前会话句柄：路由清理 query 会使内容区组件的 fullPath key 变化、
 * 触发工作台重挂载，setup 内的 ref 会被重建；这里用模块级句柄在重挂载后恢复。
 * 仅驻留内存，刷新页面即清空，不会在刷新后重复直达。
 */
const activeSessionHolder: {
  agentKey?: string;
  agentName?: string;
  sessionId?: string;
} = {};

export function useAgentChat() {
  const accessStore = useAccessStore();
  const sessionId = ref<string>();
  const runId = ref<string>();
  const agentKey = ref<string>();
  const agentName = ref<string>();
  const stage = ref('');
  const loading = ref(false);

  const authHeaders = (): Record<string, string> =>
    accessStore.accessToken
      ? { Authorization: `Bearer ${accessStore.accessToken}` }
      : {};

  /** 本轮待发送的附件，随最后一条用户消息 parts 一起提交 */
  const pendingAttachments = ref<AgentAttachmentMeta[]>([]);

  /** 合并鉴权头，HeadersInit 可能是 Headers 或数组，统一转 Headers */
  const mergeHeaders = (base?: HeadersInit): Headers => {
    const headers = new Headers(base);
    for (const [key, value] of Object.entries(authHeaders())) {
      headers.set(key, value);
    }
    return headers;
  };

  const transport = new DefaultChatTransport<AgentUIMessage>({
    api: '/api/agent/chat',
    body: () => ({ sessionId: sessionId.value }),
    credentials: 'include',
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      const nextSession = response.headers.get('x-agent-session-id');
      const nextRun = response.headers.get('x-agent-run-id');
      const nextAgentKey = response.headers.get('x-agent-key');
      const nextAgentName = response.headers.get('x-agent-name');
      if (nextSession) sessionId.value = nextSession;
      if (nextRun) runId.value = nextRun;
      if (nextAgentKey) agentKey.value = nextAgentKey;
      if (nextAgentName) agentName.value = decodeURIComponent(nextAgentName);
      return response;
    },
    headers: () => mergeHeaders(),
    prepareSendMessagesRequest: ({ messages, messageId, trigger }) => {
      // 附件挂到最后一条用户消息的 parts 上，后端据此解析文档并落库附件名
      const lastIndex = messages.length - 1;
      const augmented = messages.map((message, index) => {
        if (
          message.role !== 'user' ||
          index !== lastIndex ||
          pendingAttachments.value.length === 0
        ) {
          return message;
        }
        return {
          ...message,
          parts: [
            ...(message.parts ?? []),
            ...pendingAttachments.value.map((attachment) => ({
              data: attachment,
              type: 'attachment',
            })),
          ],
        };
      });
      return {
        body: {
          messageId,
          messages: augmented,
          sessionId: sessionId.value,
          trigger,
        },
      };
    },
    prepareReconnectToStreamRequest: ({ credentials, headers }) => ({
      api: `/api/agent/chat/${sessionId.value}/stream?runId=${runId.value}`,
      credentials,
      headers: mergeHeaders(headers),
    }),
  });

  const chat = useChat<AgentUIMessage>({
    onData: (part) => {
      if (part.type === 'data-stage') stage.value = part.data.label;
    },
    onError: () => {
      stage.value = '';
    },
    onFinish: () => {
      stage.value = '';
    },
    transport,
  });

  /** 发送一条消息，可携带附件元信息 */
  async function send(text: string, attachments: AgentAttachmentMeta[] = []) {
    const content = text.trim();
    if (!content && attachments.length === 0) return;
    pendingAttachments.value = attachments;
    await chat.sendMessage({ text: content });

    // 本地乐观用户消息立即挂上附件 part，发送后即可看到 chip；
    // 不可变替换消息数组以触发响应式（SDK 消息元素不是响应式代理，直接改属性不更新视图）。
    // 出站请求的附件挂接仍由 prepareSendMessagesRequest 完成，后端据此解析并落库附件名。
    const attachmentParts = attachments.map((attachment) => ({
      data: attachment,
      type: 'attachment',
    }));
    const list = chat.messages.value;
    const lastIndex = list.length - 1;
    chat.messages.value = list.map((message, index) => {
      if (message.role !== 'user' || index !== lastIndex) return message;
      return {
        ...message,
        parts: [
          ...(Array.isArray(message.parts) ? message.parts : []),
          ...attachmentParts,
        ],
      };
    }) as unknown as AgentUIMessage[];
    pendingAttachments.value = [];
  }

  /** 停止生成：先停服务端 run，再断本地流 */
  async function stop() {
    if (sessionId.value) {
      try {
        await stopAgent(sessionId.value, runId.value);
      } catch {
        // 服务端 run 已结束时忽略
      }
    }
    await chat.stop();
    stage.value = '';
  }

  /** 断线续流 */
  function resume() {
    return chat.resumeStream();
  }

  /**
   * 打开历史会话。
   *
   * @param id 会话 ID
   */
  async function openSession(
    id: string,
    agent?: { agentKey?: string; agentName?: string },
  ) {
    loading.value = true;
    try {
      const { items } = await getSessionMessages(id);
      sessionId.value = id;
      agentKey.value = agent?.agentKey;
      agentName.value = agent?.agentName;
      activeSessionHolder.sessionId = id;
      activeSessionHolder.agentKey = agent?.agentKey;
      activeSessionHolder.agentName = agent?.agentName;
      chat.messages.value = items.map((item) => ({
        id: item.id,
        parts: item.parts,
        role: item.role,
        // 仅用于消息列表时间展示，不参与流式 / 审批逻辑
        createTime: item.createTime,
      })) as unknown as AgentUIMessage[];
    } finally {
      loading.value = false;
    }
  }

  /** 新会话 */
  function newSession() {
    activeSessionHolder.sessionId = undefined;
    activeSessionHolder.agentKey = undefined;
    activeSessionHolder.agentName = undefined;
    sessionId.value = undefined;
    runId.value = undefined;
    agentKey.value = undefined;
    agentName.value = undefined;
    stage.value = '';
    chat.messages.value = [];
  }

  const busy = computed(
    () =>
      chat.status.value === 'submitted' || chat.status.value === 'streaming',
  );

  return {
    activeSessionHolder,
    agentKey,
    agentName,
    busy,
    error: chat.error,
    loading,
    messages: chat.messages,
    newSession,
    openSession,
    resume,
    runId,
    send,
    sessionId,
    stage,
    status: chat.status,
    stop,
    addToolApprovalResponse: chat.addToolApprovalResponse,
  };
}
