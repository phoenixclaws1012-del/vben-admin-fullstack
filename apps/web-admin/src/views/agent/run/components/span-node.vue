<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed } from 'vue';

import { Collapse, CollapsePanel } from 'antdv-next';

import AgentJsonViewer from '../../shared/agent-json-viewer.vue';
import { RUN_STATUS_META, SPAN_TYPE_META } from '../../shared/status';

/**
 * 链路节点。
 *
 * 层级用「缩进 + 左侧连接线」表达：
 * - 子节点统一渲染在带左侧竖线的容器里，同层节点左边缘对齐；
 * - 竖线随子节点容器收口，最后一个子节点下方不再出线；
 * - 每个节点是一行紧凑条目（类型 / 名称 / 状态 / 耗时 / 开始时间），不是卡片。
 *
 * payload 默认折叠，点开后用统一的 JsonViewer 展示，内部按高度滚动；
 * 空 payload 不出现折叠入口。
 */
const props = withDefaults(
  defineProps<{ depth?: number; span: AgentApi.Span }>(),
  { depth: 0 },
);

const typeMeta = computed(
  () => SPAN_TYPE_META[props.span.type] ?? SPAN_TYPE_META.route,
);

/** 接口没有给 span 状态：未结束即进行中，已结束按成功展示；失败原因在 payload 里 */
const statusMeta = computed(() =>
  props.span.endedAt ? RUN_STATUS_META.succeeded : RUN_STATUS_META.running,
);

const hasPayload = computed(() => {
  const payload = props.span.payload;
  if (payload === null || payload === undefined) return false;
  if (Array.isArray(payload)) return payload.length > 0;
  return Object.keys(payload).length > 0;
});

function durationText() {
  if (!props.span.endedAt) return '进行中';
  const ms =
    new Date(props.span.endedAt).getTime() -
    new Date(props.span.startedAt).getTime();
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
        class="min-w-0 flex-1 truncate font-mono text-xs"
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
    <div v-if="span.children.length" class="ml-3 border-l border-border pl-3">
      <SpanNode
        v-for="child in span.children"
        :key="child.id"
        :depth="depth + 1"
        :span="child"
      />
    </div>
  </div>
</template>
