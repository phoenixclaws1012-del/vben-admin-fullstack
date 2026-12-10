<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, onMounted, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page } from '@vben/common-ui';

import {
  Button,
  DateRangePicker,
  Input,
  Select,
  Tag,
  Tooltip,
} from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getDefinitionList, getRunList, getRunSummary } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { createDateRangeCodec } from '#/utils/date-range-codec';

import { exportCsv } from '../shared/export-csv';
import TraceDrawer from './components/trace-drawer.vue';

/**
 * 运行记录。
 *
 * 一行一次请求：状态、耗时、token、成本与降级标记；
 * 筛选条件与列表、汇总共用同一组参数，保证「汇总口径 = 列表口径」；
 * 点「链路」看 run → agent → llm / tool 的 span 树。
 */
interface RunFilters {
  agentKey?: string;
  range?: [Dayjs, Dayjs] | null;
  status?: AgentApi.Run['status'];
}

const rows = ref<AgentApi.Run[]>([]);
const drawer = ref<InstanceType<typeof TraceDrawer>>();
const summary = ref<AgentApi.RunSummary | null>(null);
const agentOptions = ref<{ label: string; value: string }[]>([]);
const filters = ref<RunFilters>({});

const { hasAccessByCodes } = useAccess();
/** 无 Agent:Definition:List 权限时，Agent 筛选降级为手工输入 key */
const canReadDefinitions = computed(() =>
  hasAccessByCodes(['Agent:Definition:List']),
);

const statusOptions = [
  { label: '成功', value: 'succeeded' },
  { label: '失败', value: 'failed' },
  { label: '已停止', value: 'stopped' },
  { label: '进行中', value: 'running' },
];

const statusLabels: Record<string, string> = {
  failed: '失败',
  running: '进行中',
  stopped: '已停止',
  succeeded: '成功',
};

const statusColors: Record<string, string> = {
  failed: 'red',
  running: 'blue',
  stopped: 'orange',
  succeeded: 'green',
};

/** 复用日期区间编解码：Dayjs 区间转 ISO 闭区间 startTime / endTime */
const rangeCodec = createDateRangeCodec<{ timeRange?: [Dayjs, Dayjs] }>()({
  endField: 'endTime',
  rangeField: 'timeRange',
  startField: 'startTime',
  withTime: false,
});

/** 拉取 Agent 定义作为下拉选项；失败静默降级，不刷屏报错 */
async function loadDefinitionOptions() {
  if (!canReadDefinitions.value) return;
  try {
    const definitions = await getDefinitionList();
    const seen = new Set<string>();
    agentOptions.value = definitions
      .filter((item) => {
        if (seen.has(item.key)) return false;
        seen.add(item.key);
        return true;
      })
      .map((item) => ({
        label: `${item.name}（${item.key}）`,
        value: item.key,
      }));
  } catch {
    agentOptions.value = [];
  }
}

function buildParams(page: {
  currentPage: number;
  pageSize: number;
}): AgentApi.RunListParams {
  const { endTime, startTime } = rangeCodec.encode({
    timeRange: filters.value.range ?? undefined,
  });
  return {
    agentKey: filters.value.agentKey || undefined,
    endTime,
    page: page.currentPage,
    pageSize: page.pageSize,
    startTime,
    status: filters.value.status,
  };
}

/** 汇总与列表同口径；汇总接口失败时卡片置空，不影响表格 */
async function refreshSummary(params: AgentApi.RunListParams) {
  try {
    summary.value = await getRunSummary(params);
  } catch {
    summary.value = null;
  }
}

const columns = [
  { field: 'id', minWidth: 280, title: 'traceId' },
  { field: 'agentKey', minWidth: 120, title: 'Agent' },
  { field: 'agentVersion', title: '版本', width: 70 },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 90 },
  {
    field: 'degraded',
    slots: { default: 'degraded' },
    title: '降级',
    width: 80,
  },
  { field: 'sessionId', minWidth: 200, title: '会话 ID' },
  { field: 'errorCode', minWidth: 110, title: '错误码' },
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

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          const params = buildParams(page);
          const result = await getRunList(params);
          rows.value = result.items;
          refreshSummary(params);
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

/** 筛选变化后回到第 1 页，列表与汇总一起刷新 */
function onFilterChange() {
  gridApi.query({ currentPage: 1 });
}

function onReset() {
  filters.value = {};
  gridApi.reload({ currentPage: 1 });
}

function onExport() {
  exportCsv(
    'agent-runs',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}

function onTrace(row: AgentApi.Run) {
  drawer.value?.show(row);
}

function formatTime(value: string) {
  return value
    ? new Date(value).toLocaleString('zh-CN', { hour12: false })
    : '—';
}

function formatRate(rate: null | number | undefined) {
  if (rate === null || rate === undefined) return '—';
  return `${(rate * 100).toFixed(1)}%`;
}

const summaryCards = computed(() => {
  const s = summary.value;
  return [
    {
      label: '总数',
      tip: '当前筛选范围内的运行记录总数',
      value: s ? s.total : '—',
    },
    {
      label: '成功率',
      tip: '成功率 = 成功 /（成功 + 失败）；进行中、已停止不计入分母，无已结束记录时为空',
      value: formatRate(s?.successRate),
    },
    {
      label: '平均耗时',
      tip: '仅统计有耗时的记录；无数据时为空',
      value:
        s && s.avgLatencyMs !== null && s.avgLatencyMs !== undefined
          ? `${s.avgLatencyMs} ms`
          : '—',
    },
    {
      label: '总成本',
      tip: '当前筛选范围内成本求和（元）',
      value: s ? `¥${s.totalCost.toFixed(4)}` : '—',
    },
    {
      label: '输入 token',
      tip: '当前筛选范围内输入 token 合计',
      value: s ? s.inputTokens : '—',
    },
    {
      label: '输出 token',
      tip: '当前筛选范围内输出 token 合计',
      value: s ? s.outputTokens : '—',
    },
  ];
});

onMounted(loadDefinitionOptions);
</script>

<template>
  <Page auto-content-height>
    <TraceDrawer ref="drawer" />

    <div class="mb-3 flex flex-wrap items-center gap-2">
      <Select
        v-if="canReadDefinitions"
        v-model:value="filters.agentKey"
        allow-clear
        class="w-56"
        :options="agentOptions"
        option-filter-prop="label"
        placeholder="全部 Agent"
        show-search
        @change="onFilterChange"
      />
      <Input
        v-else
        v-model:value="filters.agentKey"
        allow-clear
        class="w-56"
        placeholder="Agent key"
        @change="onFilterChange"
      />
      <Select
        v-model:value="filters.status"
        allow-clear
        class="w-36"
        :options="statusOptions"
        placeholder="全部状态"
        @change="onFilterChange"
      />
      <DateRangePicker
        v-model:value="filters.range"
        class="w-72"
        @change="onFilterChange"
      />
      <Button @click="onReset">重置</Button>
    </div>

    <div class="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <div
        v-for="card in summaryCards"
        :key="card.label"
        class="rounded-lg border border-gray-200 p-3"
      >
        <div class="flex items-center gap-1 text-xs text-gray-500">
          {{ card.label }}
          <Tooltip :title="card.tip">
            <span class="cursor-help text-gray-400">?</span>
          </Tooltip>
        </div>
        <div class="mt-1 text-lg font-semibold">{{ card.value }}</div>
      </div>
    </div>

    <Grid table-title="运行记录">
      <template #toolbar-tools>
        <TableToolbar>
          <template #icons>
            <VxeButton
              v-access:code="'Agent:Run:List'"
              circle
              icon="vxe-icon-download"
              title="导出 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #status="{ row }">
        <Tag :color="statusColors[row.status] ?? 'default'">
          {{ statusLabels[row.status] ?? row.status }}
        </Tag>
      </template>
      <template #degraded="{ row }">
        <Tag v-if="row.degraded" color="orange">降级</Tag>
        <span v-else class="text-xs text-gray-400">-</span>
      </template>
      <template #sessionId="{ row }">
        <span class="font-mono text-xs">{{ row.sessionId || '—' }}</span>
      </template>
      <template #errorCode="{ row }">
        <span v-if="row.errorCode" class="text-red-500">{{
          row.errorCode
        }}</span>
        <span v-else class="text-xs text-gray-400">-</span>
      </template>
      <template #createTime="{ row }">
        <span>{{ formatTime(row.createTime) }}</span>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Run:List'"
          size="small"
          type="link"
          @click="onTrace(row)"
          >
链路
</Button>
      </template>
    </Grid>
  </Page>
</template>
