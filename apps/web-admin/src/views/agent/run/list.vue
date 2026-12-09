<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getRunList } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';
import TraceDrawer from './components/trace-drawer.vue';

/**
 * 运行记录。
 *
 * 一行一次请求：状态、耗时、token、成本与降级标记；
 * 点「链路」看 span 树。
 */
const rows = ref<AgentApi.Run[]>([]);
const drawer = ref<InstanceType<typeof TraceDrawer>>();

const columns = [
  { field: 'id', minWidth: 280, title: 'traceId' },
  { field: 'agentKey', minWidth: 110, title: 'Agent' },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 90 },
  {
    field: 'degraded',
    slots: { default: 'degraded' },
    title: '降级',
    width: 80,
  },
  { field: 'model', minWidth: 130, title: '模型' },
  { field: 'latencyMs', title: '耗时(ms)', width: 100 },
  { field: 'inputTokens', title: '输入', width: 90 },
  { field: 'outputTokens', title: '输出', width: 90 },
  { field: 'cost', title: '成本(元)', width: 100 },
  { field: 'createTime', minWidth: 160, title: '时间' },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 90,
  },
];

const exportColumns = columns.flatMap((item) =>
  item.field ? [{ key: item.field, title: item.title }] : [],
);

const [Grid] = useVbenVxeGrid({
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          const result = await getRunList({
            page: page.currentPage,
            pageSize: page.pageSize,
          });
          rows.value = result.items;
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
  } as VxeTableGridOptions<AgentApi.Run>,
});

function onExport() {
  exportCsv(
    'agent-runs',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}

function onTrace(row: AgentApi.Run) {
  drawer.value?.show(row.id);
}
</script>

<template>
  <Page auto-content-height>
    <TraceDrawer ref="drawer" />
    <Grid table-title="运行记录">
      <template #toolbar-tools>
        <TableToolbar>
          <template #icons>
            <VxeButton
              circle
              icon="vxe-icon-download"
              title="导出 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #status="{ row }">
        <Tag
          :color="
            row.status === 'succeeded'
              ? 'green'
              : row.status === 'running'
                ? 'blue'
                : row.status === 'stopped'
                  ? 'orange'
                  : 'red'
          "
        >
          {{ row.status }}
        </Tag>
      </template>
      <template #degraded="{ row }">
        <Tag v-if="row.degraded" color="orange">降级</Tag>
        <span v-else class="text-xs text-gray-400">-</span>
      </template>
      <template #action="{ row }">
        <Button size="small" type="link" @click="onTrace(row)">链路</Button>
      </template>
    </Grid>
  </Page>
</template>
