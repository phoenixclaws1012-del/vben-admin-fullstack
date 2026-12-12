<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, Modal, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getMetricTables } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { DRAWER_WIDTH } from '../../shared/layout';

/**
 * 数据表页签。
 *
 * 只展示已经在 `data-scope-policy.ts` 登记范围策略的表；字段来自
 * information_schema，不展示样例数据。新增表仍需开发登记并走代码评审。
 */
const tableDetail = ref<AgentApi.MetricTable | null>(null);

const columns = [
  { field: 'label', minWidth: 130, title: '业务表' },
  { field: 'table', minWidth: 150, title: '物理表' },
  {
    field: 'scope',
    slots: { default: 'scope' },
    title: '范围策略',
    width: 120,
  },
  { field: 'dimensions', slots: { default: 'dimensions' }, title: '维度' },
  {
    field: 'columns',
    slots: { default: 'columns' },
    title: '字段数',
    width: 90,
  },
  {
    field: 'metricCount',
    slots: { default: 'metrics' },
    title: '指标',
    width: 110,
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 110,
  },
];

const [Grid] = useVbenVxeGrid<AgentApi.MetricTable>({
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => {
          const list = await getMetricTables();
          return { items: list, total: list.length };
        },
      },
    },
    rowConfig: { keyField: 'table' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: false,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.MetricTable>,
});

const [DetailDrawer, detailDrawerApi] = useVbenDrawer<AgentApi.MetricTable>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    tableDetail.value = detailDrawerApi.getData() ?? null;
  },
});

function onDetail(row: AgentApi.MetricTable) {
  detailDrawerApi.setData(row).open();
}

function showOnboardingHelp() {
  Modal.info({
    content:
      '新表接入需要开发在 data-scope-policy.ts 登记表白名单、归属列、维度与小样本阈值，并走代码评审。登记后这里会自动出现字段与指标引用，后台不提供直接放开表权限的入口。',
    okText: '知道了',
    title: '新表怎么接入',
  });
}

function scopeLabel(scope: AgentApi.MetricTable['scope']) {
  return scope === 'owned' ? '表内归属列' : '关联用户判定';
}
</script>

<template>
  <div class="flex h-full flex-col">
    <Grid table-title="数据表">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button @click="showOnboardingHelp">接入说明</Button>
          </template>
        </TableToolbar>
      </template>
      <template #scope="{ row }">
        <Tag>{{ scopeLabel(row.scope) }}</Tag>
      </template>
      <template #dimensions="{ row }">
        <Tag v-for="item in row.dimensions" :key="item" class="mr-1">
          {{ item }}
        </Tag>
      </template>
      <template #columns="{ row }">
        {{ row.columns.length }}
      </template>
      <template #metrics="{ row }">
        <span class="text-sm">{{ row.enabledMetricCount }}</span>
        <span class="text-xs text-muted-foreground">
          / {{ row.metricCount }}</span>
      </template>
      <template #action="{ row }">
        <Button size="small" type="link" @click="onDetail(row)">
          查看字段
        </Button>
      </template>
    </Grid>

    <DetailDrawer :class="DRAWER_WIDTH.md" :footer="false" title="数据表字段">
      <div class="space-y-4 p-4 text-sm">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <span class="text-muted-foreground">业务表：</span>{{ tableDetail?.label }}
          </div>
          <div>
            <span class="text-muted-foreground">物理表：</span>{{ tableDetail?.table }}
          </div>
          <div>
            <span class="text-muted-foreground">范围策略：</span>{{ tableDetail ? scopeLabel(tableDetail.scope) : '—' }}
          </div>
          <div>
            <span class="text-muted-foreground">小样本阈值：</span>{{ tableDetail?.minCellSize ?? '—' }}
          </div>
        </div>
        <div class="flex flex-wrap gap-1">
          <Tag v-for="item in tableDetail?.dimensions ?? []" :key="item">
            {{ item }}
          </Tag>
        </div>
        <div class="overflow-auto rounded border border-border">
          <table class="w-full text-xs">
            <thead>
              <tr class="bg-muted">
                <th class="px-3 py-2 text-left font-medium">字段</th>
                <th class="px-3 py-2 text-left font-medium">类型</th>
                <th class="px-3 py-2 text-left font-medium">可空</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="column in tableDetail?.columns ?? []"
                :key="column.name"
                class="border-t border-border"
              >
                <td class="px-3 py-2 font-mono text-muted-foreground">
                  {{ column.name }}
                </td>
                <td class="px-3 py-2 text-muted-foreground">
                  {{ column.dataType }}
                </td>
                <td class="px-3 py-2 text-muted-foreground">
                  {{ column.nullable ? '是' : '否' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-muted-foreground">
          字段只读；新增表或改范围策略需要开发登记，不能在后台直接改。
        </p>
      </div>
    </DetailDrawer>
  </div>
</template>
