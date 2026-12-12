<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Tag } from 'antdv-next';

import { DRAWER_WIDTH } from '../../shared/layout';
import { kindLabel } from '../model';
import SchemaPanel from './schema-panel.vue';

/**
 * 工具详情（只读）。
 *
 * inputSchema / outputSchema / permissionCode 是代码里的契约，
 * 这里只展示；编辑入口只开放说明与启用状态。
 */
const detail = ref<AgentApi.Tool | null>(null);

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Tool>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    detail.value = drawerApi.getData() ?? null;
  },
});

/** 打开指定工具的详情 */
function open(row: AgentApi.Tool) {
  drawerApi.setData(row).open();
}

defineExpose({ open });
</script>

<template>
  <Drawer :class="DRAWER_WIDTH.md" :footer="false" title="工具详情">
    <div class="space-y-3 p-4">
      <div class="grid grid-cols-2 gap-3 text-sm">
        <div class="min-w-0 break-all">
          <span class="text-muted-foreground">Key：</span>
          {{ detail?.key }}
        </div>
        <div class="min-w-0 break-all">
          <span class="text-muted-foreground">名称：</span>
          {{ detail?.name }}
        </div>
        <div class="min-w-0 break-all">
          <span class="text-muted-foreground">类型：</span>
          {{ detail ? kindLabel(detail.kind) : '—' }}
        </div>
        <div class="min-w-0 break-all">
          <span class="text-muted-foreground">权限码：</span>
          <Tag v-if="detail?.permissionCode">
            {{ detail.permissionCode }}
          </Tag>
          <span v-else class="text-muted-foreground">无额外权限</span>
        </div>
      </div>
      <p class="min-w-0 break-all text-sm leading-6">
        {{ detail?.description || '—' }}
      </p>
      <SchemaPanel :schema="detail?.inputSchema" title="入参 Schema" />
      <SchemaPanel :schema="detail?.outputSchema" title="出参 Schema" />
    </div>
  </Drawer>
</template>
