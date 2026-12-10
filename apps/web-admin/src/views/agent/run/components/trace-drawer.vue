<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, Empty, Spin, Tag } from 'antdv-next';

import { getRunSpans } from '#/api/agent';
import { message } from '#/utils/message';

import SpanNode from './span-node.vue';

/**
 * 链路抽屉。
 *
 * 顶部展示 run 级元信息（会话、错误码、版本、降级、成本与用量），
 * 下面展示 run → agent → llm / tool 的 span 树；
 * 原始错误只在 span.payload 里，对外不可见。
 *
 * 工作台页面不支持通过 URL 携带会话直接打开，这里只提供复制 sessionId，
 * 不做点击无反应的跳转入口。
 */
const loading = ref(false);
const spans = ref<AgentApi.Span[]>([]);
const run = ref<AgentApi.Run | null>(null);

const statusLabels: Record<string, string> = {
  failed: '失败',
  running: '进行中',
  stopped: '已停止',
  succeeded: '成功',
};

const statusColors: Record<string, string> = {
  failed: 'red',
  running: 'blue',
  stopped: 'orange',
  succeeded: 'green',
};

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Run>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    run.value = data;
    spans.value = [];
    loading.value = true;
    try {
      spans.value = await getRunSpans(data.id);
    } finally {
      loading.value = false;
    }
  },
});

function show(row: AgentApi.Run) {
  drawerApi.setData(row).open();
}

defineExpose({ show });

async function copySessionId() {
  if (!run.value?.sessionId) return;
  try {
    await navigator.clipboard.writeText(run.value.sessionId);
    message.success('会话 ID 已复制');
  } catch {
    message.error('复制失败，请手动复制');
  }
}

function formatTime(value: string) {
  return value
    ? new Date(value).toLocaleString('zh-CN', { hour12: false })
    : '—';
}
</script>

<template>
  <Drawer :footer="false" class="w-[640px] max-w-[94vw]" title="运行链路">
    <div class="p-4">
      <div
        v-if="run"
        class="mb-4 rounded-lg border border-gray-200 p-3 text-sm"
      >
        <div class="grid grid-cols-2 gap-x-4 gap-y-2">
          <div class="col-span-2">
            <span class="text-xs text-gray-500">traceId</span>
            <div class="font-mono text-xs text-gray-700">{{ run.id }}</div>
          </div>
          <div class="col-span-2">
            <span class="text-xs text-gray-500">会话 ID</span>
            <div class="flex items-center gap-2">
              <span class="font-mono text-xs text-gray-700">{{
                run.sessionId
              }}</span>
              <Button size="small" type="link" @click="copySessionId">
复制
</Button>
            </div>
          </div>
          <div>
            <span class="text-xs text-gray-500">Agent</span>
            <div class="text-gray-700">
              {{ run.agentKey }}（v{{ run.agentVersion }}）
            </div>
          </div>
          <div>
            <span class="text-xs text-gray-500">状态</span>
            <div>
              <Tag :color="statusColors[run.status] ?? 'default'">
                {{ statusLabels[run.status] ?? run.status }}
              </Tag>
            </div>
          </div>
          <div>
            <span class="text-xs text-gray-500">模型</span>
            <div class="text-gray-700">{{ run.model ?? '—' }}</div>
          </div>
          <div>
            <span class="text-xs text-gray-500">降级</span>
            <div>
              <Tag v-if="run.degraded" color="orange">降级</Tag>
              <span v-else class="text-gray-400">否</span>
            </div>
          </div>
          <div>
            <span class="text-xs text-gray-500">耗时</span>
            <div class="text-gray-700">
              {{ run.latencyMs === null ? '—' : `${run.latencyMs} ms` }}
            </div>
          </div>
          <div>
            <span class="text-xs text-gray-500">错误码</span>
            <div class="text-red-500">{{ run.errorCode ?? '—' }}</div>
          </div>
          <div>
            <span class="text-xs text-gray-500">成本（元）</span>
            <div class="text-gray-700">{{ run.cost.toFixed(4) }}</div>
          </div>
          <div>
            <span class="text-xs text-gray-500">Token（输入 / 输出）</span>
            <div class="text-gray-700">
              {{ run.inputTokens }} / {{ run.outputTokens }}
            </div>
          </div>
          <div class="col-span-2">
            <span class="text-xs text-gray-500">创建时间</span>
            <div class="text-gray-700">{{ formatTime(run.createTime) }}</div>
          </div>
        </div>
      </div>

      <Spin v-if="loading" />
      <Empty v-else-if="!spans.length" description="没有链路数据" />
      <div v-else class="space-y-3">
        <SpanNode v-for="span in spans" :key="span.id" :span="span" />
      </div>
    </div>
  </Drawer>
</template>
