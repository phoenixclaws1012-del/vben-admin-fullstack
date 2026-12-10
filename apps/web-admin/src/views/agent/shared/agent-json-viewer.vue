<script lang="ts" setup>
import type { Recordable } from '@vben/types';

import { computed } from 'vue';

import { JsonViewer } from '@vben/common-ui';

/**
 * Agent 管理页统一的 JSON 展示。
 *
 * 直接包 Vben 自带的 JsonViewer：带边框、可复制、默认只展开一层，
 * 超出高度内部滚动（不撑破抽屉/弹窗），空值给可读占位而不是空白块。
 *
 * 用法：
 * <AgentJsonViewer :value="span.payload" />
 * <AgentJsonViewer :value="tool.inputSchema" :expand-depth="2" max-height="360px" />
 */
const props = withDefaults(
  defineProps<{
    /** 空值占位文案 */
    emptyText?: string;
    /** 默认展开层数 */
    expandDepth?: number;
    /** 内容区最大高度 */
    maxHeight?: string;
    /** 要展示的结构，对象、数组或 JSON 字符串 */
    value?: unknown;
  }>(),
  {
    emptyText: '暂无数据',
    expandDepth: 1,
    maxHeight: '240px',
    value: undefined,
  },
);

const isEmpty = computed(() => {
  const value = props.value;
  if (value === null || value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object')
    return Object.keys(value as object).length === 0;
  return false;
});

const normalized = computed<Recordable<any> | string>(() => {
  const value = props.value;
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return value as Recordable<any>;
  return {};
});
</script>

<template>
  <p v-if="isEmpty" class="text-xs text-muted-foreground">
    {{ emptyText }}
  </p>
  <div v-else class="overflow-auto" :style="{ maxHeight }">
    <JsonViewer
      :value="normalized"
      :expand-depth="expandDepth"
      boxed
      copyable
    />
  </div>
</template>
