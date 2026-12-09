<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Empty, Spin } from 'antdv-next';

import { getRunSpans } from '#/api/agent';

import SpanNode from './span-node.vue';

/**
 * 链路抽屉。
 *
 * 展示 run → agent → llm / tool 的耗时、用量与降级标记；
 * 原始错误只在 span.payload 里，对外不可见。
 */
const loading = ref(false);
const spans = ref<AgentApi.Span[]>([]);

const [Drawer, drawerApi] = useVbenDrawer<string>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const runId = drawerApi.getData();
    if (!runId) return;
    spans.value = [];
    loading.value = true;
    try {
      spans.value = await getRunSpans(runId);
    } finally {
      loading.value = false;
    }
  },
});

function show(runId: string) {
  drawerApi.setData(runId).open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :footer="false" class="w-[640px] max-w-[94vw]" title="运行链路">
    <div class="p-4">
      <Spin v-if="loading" />
      <Empty v-else-if="!spans.length" description="没有链路数据" />
      <div v-else class="space-y-3">
        <SpanNode v-for="span in spans" :key="span.id" :span="span" />
      </div>
    </div>
  </Drawer>
</template>
