<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed } from 'vue';

import { Collapse, CollapsePanel } from 'antdv-next';

import AgentJsonViewer from '../../shared/agent-json-viewer.vue';
import { SPAN_TYPE_META } from '../../shared/status';
import { spanStatusMeta } from '../span-status';

/**
 * 链路节点（经过「只看失败」裁剪后的视图模型）。
 *
 * - `path: true` 表示该节点是失败节点的祖先链，保留展示但不伪造其状态；
 * - `span` 是接口原始节点，`children` 是裁剪后的子节点视图模型。
 */
export interface VisibleSpan {
  path: boolean;
  span: AgentApi.Span;
  children: VisibleSpan[];
}

/**
 * 链路节点。
 *
 * 层级用「缩进 + 左侧连接线」表达：
 * - 子节点统一渲染在带左侧竖线的容器里，同层节点左边缘对齐；
 * - 竖线随子节点容器收口，最后一个子节点下方不再出线；
 * - 每个节点是一行紧凑条目（类型 / 名称 / 状态 / 耗时 / 开始时间），不是卡片。
 *
 * 状态点 + 文案取自 span 自身状态；失败节点额外把 payload 里的错误信息
 * 单独提出来置顶展示，payload 详情默认折叠，点开后用统一 JsonViewer 展示。
 */
const props = withDefaults(
  defineProps<{ depth?: number; node: VisibleSpan }>(),
  { depth: 0 },
);

const span = computed(() => props.node.span);
const typeMeta = computed(
  () => SPAN_TYPE_META[span.value.type] ?? SPAN_TYPE_META.route,
);
const statusMeta = computed(() => spanStatusMeta(span.value.status));

const hasPayload = computed(() => {
  const payload = span.value.payload;
  if (payload === null || payload === undefined) return false;
  if (Array.isArray(payload)) return payload.length > 0;
  return Object.keys(payload).length > 0;
});

/** 从 payload 里递归找可读错误文案；找不到返回 null */
const errorText = computed(() =>
  span.value.status === 'failed' ? readPayloadError(span.value.payload) : null,
);

function readPayloadError(payload: unknown): null | string {
  if (payload === null || payload === undefined) return null;
  if (typeof payload === 'string') return payload.trim() || null;
  if (typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  for (const key of ['error', 'errorMessage', 'errorText', 'message']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    const nested = readPayloadError(value);
    if (nested) return nested;
  }
  return null;
}

function durationText() {
  if (!span.value.endedAt) return '进行中';
  const ms =
    new Date(span.value.endedAt).getTime() -
    new Date(span.value.startedAt).getTime();
  return `${ms} ms`;
}

function clockText(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
</script>

<template>
  <div class="flex flex-col">
    <!-- 节点行：单行不换行，固定行高，展开折叠时不抖动 -->
    <div class="relative flex h-9 items-center gap-2">
      <!-- 父级竖线到本行的横向短枝（根节点没有连接线） -->
      <span
        v-if="depth > 0"
        aria-hidden
        class="absolute -left-3 top-1/2 h-px w-3 bg-border"
      ></span>
      <span
        class="shrink-0 rounded px-1.5 py-0.5 text-xs leading-4"
        :class="typeMeta.tone"
      >
        {{ typeMeta.label }}
      </span>
      <span
        v-if="node.path"
        class="shrink-0 rounded border border-border px-1.5 py-0.5 text-xs leading-4 text-muted-foreground"
        title="失败节点的祖先链"
      >
        路径
      </span>
      <span
        class="min-w-0 flex-1 truncate font-mono text-xs"
        :class="node.path ? 'text-muted-foreground' : undefined"
        :title="span.name"
      >
        {{ span.name }}
      </span>
      <span
        class="flex shrink-0 items-center gap-1.5 text-xs"
        :class="statusMeta.text"
      >
        <span class="h-1.5 w-1.5 rounded-full" :class="statusMeta.dot"></span>
        {{ statusMeta.label }}
      </span>
      <span
        class="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground"
      >
        {{ durationText() }}
      </span>
      <span class="w-16 shrink-0 text-right text-xs text-muted-foreground">
        {{ clockText(span.startedAt) }}
      </span>
    </div>

    <!-- 失败节点的错误信息：从 payload 里提取，置顶展示，不折叠 -->
    <div
      v-if="errorText"
      class="ml-3 break-all text-xs leading-5 text-destructive"
    >
      错误：{{ errorText }}
    </div>

    <!-- payload 详情：默认折叠，空 payload 不显示入口 -->
    <Collapse v-if="hasPayload" ghost :bordered="false" class="-mt-1 ml-3">
      <CollapsePanel key="payload" header="详情">
        <AgentJsonViewer
          :value="span.payload"
          :expand-depth="1"
          max-height="240px"
        />
      </CollapsePanel>
    </Collapse>

    <!-- 子节点：左侧竖线连续贯穿同层兄弟，容器底部即最后一个子节点的收口位置 -->
    <div v-if="node.children.length" class="ml-3 border-l border-border pl-3">
      <SpanNode
        v-for="child in node.children"
        :key="child.span.id"
        :depth="depth + 1"
        :node="child"
      />
    </div>
  </div>
</template>
