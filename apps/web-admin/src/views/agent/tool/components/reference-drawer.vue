<script lang="ts" setup>
import type { AgentToolReference } from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Empty, Skeleton, Tag } from 'antdv-next';

import { getToolReferences } from '#/api/agent';

import { DRAWER_WIDTH } from '../../shared/layout';
import { DEFINITION_STATUS_META, unknownMeta } from '../../shared/status';

/**
 * 工具引用抽屉。
 *
 * 列出引用该工具的全部 Agent 定义（draft + published）：名称、key、版本、
 * 状态 Tag 统一走 shared/status.ts。加载中 Skeleton、失败 Alert、无引用 Empty，
 * 三种状态互斥，不出现空白抽屉。
 */
const loading = ref(false);
const failed = ref(false);
const errorMessage = ref('');
const references = ref<AgentToolReference[]>([]);
const tool = ref<AgentApi.Tool | null>(null);

/** 状态文案与颜色统一走 shared/status.ts，未知状态降级中性样式 */
function statusMeta(status: AgentToolReference['status']) {
  return DEFINITION_STATUS_META[status] ?? unknownMeta(status);
}

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Tool>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    tool.value = data;
    references.value = [];
    failed.value = false;
    errorMessage.value = '';
    loading.value = true;
    try {
      const res = await getToolReferences(data.id);
      references.value = res.items ?? [];
    } catch (error) {
      failed.value = true;
      errorMessage.value = extractError(error);
    } finally {
      loading.value = false;
    }
  },
});

/** 从请求错误里取可读线索；拦截器已弹过全局提示，这里只做抽屉内展示 */
function extractError(error: unknown): string {
  const data =
    (error as { response?: { data?: Record<string, unknown> } })?.response
      ?.data ?? {};
  const message =
    typeof (data.error ?? data.message) === 'string'
      ? String(data.error ?? data.message)
      : '';
  return message || '引用列表加载失败，请稍后重试';
}

function show(row: AgentApi.Tool) {
  drawerApi.setData(row).open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :footer="false" :class="DRAWER_WIDTH.md" title="工具引用">
    <div class="flex flex-col gap-3">
      <p v-if="tool" class="text-sm text-muted-foreground">
        「{{ tool.name }}」（{{ tool.key }}）被以下 Agent 引用
      </p>

      <Skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
      <Alert v-else-if="failed" type="error" show-icon>
        <template #message>引用列表加载失败</template>
        <template #description>
          <div class="space-y-1 text-xs">
            <div v-if="errorMessage">{{ errorMessage }}</div>
            <div class="text-muted-foreground">
              可稍后重试；如持续出现，请携带线索联系管理员。
            </div>
          </div>
        </template>
      </Alert>
      <Empty
        v-else-if="!references.length"
        description="暂无 Agent 引用该工具"
      />

      <div v-else class="flex flex-col gap-2">
        <div
          v-for="item in references"
          :key="item.id"
          class="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2.5"
        >
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ item.name }}</div>
            <div class="break-all font-mono text-xs text-muted-foreground">
              {{ item.key }}
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <Tag>v{{ item.version }}</Tag>
            <Tag :color="statusMeta(item.status).tag">
              {{ statusMeta(item.status).label }}
            </Tag>
          </div>
        </div>
      </div>
    </div>
  </Drawer>
</template>
