<script lang="ts" setup>
import AgentJsonViewer from '../../shared/agent-json-viewer.vue';

/**
 * 工具入参 / 出参 Schema 只读面板。
 *
 * 统一走 shared 的 AgentJsonViewer（Vben JsonViewer）：带边框、可复制、可折叠，
 * 长 schema 在面板内部滚动；空 schema 给可读占位，不渲染空白块。
 */
withDefaults(
  defineProps<{
    /** 空 schema 占位文案 */
    emptyText?: string;
    /** 内容区最大高度 */
    maxHeight?: string;
    /** 只读 Schema 声明 */
    schema: null | Record<string, unknown> | undefined;
    /** 面板标题 */
    title: string;
  }>(),
  {
    emptyText: '无参数声明',
    maxHeight: '320px',
  },
);
</script>

<template>
  <section class="rounded-md border border-border bg-card p-3">
    <div class="mb-2 text-sm font-medium">{{ title }}</div>
    <AgentJsonViewer
      :value="schema"
      :empty-text="emptyText"
      :max-height="maxHeight"
      :expand-depth="1"
    />
  </section>
</template>
