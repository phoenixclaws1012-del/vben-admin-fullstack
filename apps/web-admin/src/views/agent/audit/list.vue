<script lang="ts" setup>
import type { AuditFilters } from './model';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, DateRangePicker, Input, Select, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getAuditLogList } from '#/api/agent';

import AgentJsonViewer from '../shared/agent-json-viewer.vue';
import { actionOptions, resourceOptions, useAuditColumns } from './data';
import {
  actionLabel,
  buildAuditQuery,
  formatTime,
  resourceLabel,
  summaryText,
} from './model';

/**
 * Agent 变更记录（只读审计）。
 *
 * 一行一次配置 / 运维操作：before/after 是字段级 diff，已在后端脱敏
 * （prompt 只存长度 + 摘要，密钥掩码）；行展开查看脱敏前后快照与请求来源。
 */
const filters = ref<AuditFilters>({});

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: useAuditColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          const result = await getAuditLogList({
            ...buildAuditQuery(filters.value),
            page: page.currentPage,
            pageSize: page.pageSize,
          });
          return result;
        },
      },
    },
    rowConfig: { keyField: 'id' },
    pagerConfig: { enabled: true },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: false,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.AuditLog>,
});

/** 筛选变化后回到第 1 页 */
function onFilterChange() {
  gridApi.query({ currentPage: 1 });
}

function onReset() {
  filters.value = {};
  gridApi.reload({ currentPage: 1 });
}
</script>

<template>
  <Page auto-content-height>
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <Select
        v-model:value="filters.resourceType"
        allow-clear
        class="w-36"
        :options="resourceOptions"
        placeholder="全部资源"
        @change="onFilterChange"
      />
      <Input
        v-model:value="filters.resourceKey"
        allow-clear
        class="w-48"
        placeholder="资源 Key"
        @change="onFilterChange"
      />
      <Input
        v-model:value="filters.actorId"
        allow-clear
        class="w-40"
        placeholder="操作人 ID"
        @change="onFilterChange"
      />
      <Select
        v-model:value="filters.action"
        allow-clear
        class="w-44"
        :options="actionOptions"
        placeholder="全部动作"
        show-search
        @change="onFilterChange"
      />
      <DateRangePicker
        v-model:value="filters.range"
        class="w-72"
        @change="onFilterChange"
      />
      <Button @click="onReset">重置</Button>
    </div>

    <Grid table-title="变更记录">
      <template #expand="{ row }">
        <div class="grid gap-3 p-3 md:grid-cols-2">
          <div>
            <div class="mb-1 text-xs text-muted-foreground">变更前</div>
            <AgentJsonViewer empty-text="无（新增）" :value="row.before" />
          </div>
          <div>
            <div class="mb-1 text-xs text-muted-foreground">变更后</div>
            <AgentJsonViewer empty-text="无（删除）" :value="row.after" />
          </div>
        </div>
        <div
          class="flex flex-wrap gap-4 px-3 pb-3 text-xs text-muted-foreground"
        >
          <span>IP：{{ row.ip ?? '—' }}</span>
          <span>请求 ID：{{ row.requestId ?? '—' }}</span>
        </div>
      </template>

      <template #createdAt="{ row }">
        <span>{{ formatTime(row.createdAt) }}</span>
      </template>

      <template #actor="{ row }">
        <span>{{ row.actorName || row.actorId || '系统' }}</span>
      </template>

      <template #action="{ row }">
        <Tag>{{ actionLabel(row.action) }}</Tag>
      </template>

      <template #resourceType="{ row }">
        <Tag>{{ resourceLabel(row.resourceType) }}</Tag>
      </template>

      <template #resourceKey="{ row }">
        <span>{{ row.resourceKey || '—' }}</span>
      </template>

      <template #summary="{ row }">
        <span class="text-muted-foreground">{{ summaryText(row) }}</span>
      </template>
    </Grid>
  </Page>
</template>
