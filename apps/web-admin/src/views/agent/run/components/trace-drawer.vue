<script lang="ts" setup>
import type { VisibleSpan } from './span-node.vue';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import {
  useVbenDrawer,
  VbenDescriptions,
  VbenDescriptionsItem,
} from '@vben/common-ui';

import { Alert, Button, Empty, Skeleton, Switch, Tag } from 'antdv-next';

import { getRunSpans } from '#/api/agent';
import { message } from '#/utils/message';

import { DRAWER_WIDTH } from '../../shared/layout';
import { DEGRADED_META, runStatusMeta } from '../../shared/status';
import SpanNode from './span-node.vue';

/**
 * 链路抽屉。
 *
 * 顶部用 Descriptions 分组展示 run 级元信息（状态、耗时、token、成本、模型、
 * 版本、降级、会话 ID、错误码等），下面展示 run → agent → llm / tool 的 span 树。
 *
 * 汇总条给出总节点数与失败节点数；存在失败节点时可开「只看失败」，树里只保留
 * 失败节点及其祖先链，祖先标记为「路径」样式，不伪造其状态。
 *
 * 加载中是 Skeleton、接口失败是 Alert（带错误码 / 请求 ID 线索）、无节点是 Empty，
 * 三种状态互斥，不出现空白抽屉；长 ID 一律 break-all，不出现横向滚动条。
 *
 * 工作台页面不支持通过 URL 携带会话直接打开，这里只提供复制 sessionId，
 * 不做点击无反应的跳转入口。
 */
const loading = ref(false);
const failed = ref(false);
const spans = ref<AgentApi.Span[]>([]);
const run = ref<AgentApi.Run | null>(null);
const onlyFailed = ref(false);
const errorInfo = ref({ errorCode: '', message: '', requestId: '' });

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Run>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    run.value = data;
    spans.value = [];
    onlyFailed.value = false;
    failed.value = false;
    errorInfo.value = { errorCode: '', message: '', requestId: '' };
    loading.value = true;
    try {
      spans.value = await getRunSpans(data.id);
    } catch (error) {
      failed.value = true;
      extractError(error);
    } finally {
      loading.value = false;
    }
  },
});

/**
 * 从请求错误里取可读线索；拦截器已弹过全局提示，这里只做抽屉内的失败展示。
 *
 * @param error 原始请求错误
 */
function extractError(error: unknown) {
  const data =
    (error as { response?: { data?: Record<string, unknown> } })?.response
      ?.data ?? {};
  errorInfo.value = {
    errorCode: typeof data.errorCode === 'string' ? data.errorCode : '',
    message:
      typeof (data.error ?? data.message) === 'string'
        ? String(data.error ?? data.message)
        : '',
    requestId: typeof data.requestId === 'string' ? data.requestId : '',
  };
}

function countAll(
  list: AgentApi.Span[],
  match?: (span: AgentApi.Span) => boolean,
): number {
  let sum = 0;
  for (const span of list) {
    const self = match && !match(span) ? 0 : 1;
    sum += self + countAll(span.children, match);
  }
  return sum;
}

/** 总节点数（含所有层级） */
const totalCount = computed(() => countAll(spans.value));
/** 失败节点数（status 为 failed 的节点） */
const failedCount = computed(() =>
  countAll(spans.value, (span) => span.status === 'failed'),
);

/** 不裁剪：整棵树原样保留，祖先链标记为 false */
function keepAll(list: AgentApi.Span[]): VisibleSpan[] {
  return list.map((span) => ({
    path: false,
    span,
    children: keepAll(span.children),
  }));
}

/** 只保留失败节点及其祖先链；祖先 path 置 true，状态仍取节点自身真实值 */
function pruneFailed(list: AgentApi.Span[]): VisibleSpan[] {
  const kept: VisibleSpan[] = [];
  for (const span of list) {
    const children = pruneFailed(span.children);
    const isFailed = span.status === 'failed';
    if (!isFailed && children.length === 0) continue;
    kept.push({ path: !isFailed, span, children });
  }
  return kept;
}

const visibleTree = computed<VisibleSpan[]>(() =>
  onlyFailed.value ? pruneFailed(spans.value) : keepAll(spans.value),
);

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
  <Drawer :footer="false" :class="DRAWER_WIDTH.lg" title="运行链路">
    <div class="flex flex-col gap-4">
      <VbenDescriptions
        v-if="run"
        :column="{ xs: 1, sm: 2, xl: 3 }"
        bordered
        size="small"
      >
        <VbenDescriptionsItem label="状态">
          <Tag :color="runStatusMeta(run.status).tag">
            {{ runStatusMeta(run.status).label }}
          </Tag>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="降级">
          <Tag v-if="run.degraded" :color="DEGRADED_META.tag">
            {{ DEGRADED_META.label }}
          </Tag>
          <span v-else class="text-muted-foreground">否</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="模型">
          <span class="break-all">{{ run.model ?? '—' }}</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="Agent">
          <span class="break-all">{{
            `${run.agentKey}（v${run.agentVersion}）`
          }}</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="耗时">
          <span class="tabular-nums">
            {{ run.latencyMs === null ? '—' : `${run.latencyMs} ms` }}
          </span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="成本（元）">
          <span class="tabular-nums">{{ run.cost.toFixed(4) }}</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="Token（输入 / 输出）">
          <span class="tabular-nums">
            {{ run.inputTokens }} / {{ run.outputTokens }}
          </span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="错误码">
          <span v-if="run.errorCode" class="break-all text-destructive">
            {{ run.errorCode }}
          </span>
          <span v-else class="text-muted-foreground">—</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="会话 ID">
          <div class="flex items-center gap-2">
            <span class="min-w-0 break-all font-mono text-xs">
              {{ run.sessionId || '—' }}
            </span>
            <Button
              size="small"
              type="link"
              :disabled="!run.sessionId"
              @click="copySessionId"
            >
              复制
            </Button>
          </div>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="Trace ID">
          <span class="break-all font-mono text-xs">{{ run.id }}</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="创建时间">
          {{ formatTime(run.createTime) }}
        </VbenDescriptionsItem>
      </VbenDescriptions>

      <!-- 节点汇总：失败数突出展示；有失败节点时才给出「只看失败」开关 -->
      <div
        v-if="!loading && !failed && spans.length"
        class="flex items-center gap-4 text-xs"
      >
        <span class="text-muted-foreground">
          总节点 <span class="font-medium">{{ totalCount }}</span>
        </span>
        <span class="text-muted-foreground">
          失败
          <span class="font-medium text-destructive">{{ failedCount }}</span>
        </span>
        <label
          v-if="failedCount > 0"
          class="ml-auto inline-flex cursor-pointer items-center gap-2 text-muted-foreground"
        >
          <Switch v-model:checked="onlyFailed" size="small" />
          只看失败
        </label>
      </div>

      <div>
        <Skeleton v-if="loading" active :paragraph="{ rows: 6 }" />
        <Alert v-else-if="failed" type="error" show-icon>
          <template #message>链路加载失败</template>
          <template #description>
            <div class="space-y-1 text-xs">
              <div v-if="errorInfo.errorCode">
                错误码：{{ errorInfo.errorCode }}
              </div>
              <div v-if="errorInfo.requestId">
                请求 ID：{{ errorInfo.requestId }}
              </div>
              <div v-if="run?.id">Trace ID：{{ run.id }}</div>
              <div v-if="errorInfo.message">{{ errorInfo.message }}</div>
              <div class="text-muted-foreground">
                可稍后重试；如持续出现，请携带上述线索联系管理员。
              </div>
            </div>
          </template>
        </Alert>
        <Empty v-else-if="!spans.length" description="该 run 没有链路节点" />
        <div v-else class="flex flex-col">
          <SpanNode
            v-for="node in visibleTree"
            :key="node.span.id"
            :node="node"
          />
        </div>
      </div>
    </div>
  </Drawer>
</template>
