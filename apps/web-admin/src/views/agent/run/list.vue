<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, h, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { Page } from '@vben/common-ui';

import {
  Modal as AntModal,
  Button,
  DateRangePicker,
  Input,
  Select,
  Switch,
  Tag,
  Tooltip,
} from 'antdv-next';
import dayjs from 'dayjs';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  exportRunsCsv,
  getDefinitionList,
  getRunList,
  getRunSummary,
  replayRun,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { createDateRangeCodec } from '#/utils/date-range-codec';
import { downloadBlob } from '#/utils/download';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { DEGRADED_META, runStatusMeta } from '../shared/status';
import TraceDrawer from './components/trace-drawer.vue';

/**
 * 运行记录。
 *
 * 一行一次请求：状态、耗时、token、成本与降级标记；
 * 筛选条件与列表、汇总共用同一组参数，保证「汇总口径 = 列表口径」；
 * 点「链路」看 run → agent → llm / tool 的 span 树；
 * 「重放」沿用原输入新建会话再跑一次，需二次确认。
 */
interface RunFilters {
  agentKey?: string;
  failedSpanOnly?: boolean;
  range?: [Dayjs, Dayjs] | null;
  status?: AgentApi.Run['status'];
}

const rows = ref<AgentApi.Run[]>([]);
const drawer = ref<InstanceType<typeof TraceDrawer>>();
const summary = ref<AgentApi.RunSummary | null>(null);
const agentOptions = ref<{ label: string; value: string }[]>([]);
const filters = ref<RunFilters>({});
const exporting = ref(false);

const { hasAccessByCodes } = useAccess();
const router = useRouter();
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

function buildQuery(): Omit<AgentApi.RunListParams, 'page' | 'pageSize'> {
  const { endTime, startTime } = rangeCodec.encode({
    timeRange: filters.value.range ?? undefined,
  });
  return {
    agentKey: filters.value.agentKey || undefined,
    endTime,
    failedSpanOnly: filters.value.failedSpanOnly || undefined,
    startTime,
    status: filters.value.status,
  };
}

function buildParams(page: {
  currentPage: number;
  pageSize: number;
}): AgentApi.RunListParams {
  return {
    ...buildQuery(),
    page: page.currentPage,
    pageSize: page.pageSize,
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
  {
    field: 'failedSpanCount',
    slots: { default: 'failedSpan' },
    title: '失败节点',
    width: 90,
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
    width: 140,
  },
];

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

/**
 * Switch 先发 change、后发 update:checked，@change 回调里读到的还是旧模型值；
 * 因此失败节点开关改用 watch，待模型落盘后再触发查询，保证列表与汇总同口径刷新。
 */
watch(
  () => filters.value.failedSpanOnly,
  () => onFilterChange(),
);

function onReset() {
  filters.value = {};
  gridApi.reload({ currentPage: 1 });
}

/** 非 HTTP 异常兜底：HTTP 错误的可读原因已由请求拦截器统一弹出 */
function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
}

/** 短 ID：列表 / 提示里展示前 8 位即可 */
function shortId(id: string) {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

/** 按当前筛选导出全部匹配记录（服务端全量，不是当前页）；导出中防连点 */
async function onExport() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const blob = await exportRunsCsv(buildQuery());
    downloadBlob(blob, `agent-runs-${dayjs().format('YYYYMMDD-HHmm')}.csv`);
    message.success('导出完成，已下载全部匹配记录');
  } catch (error) {
    if (!isHandledHttpError(error)) message.error(readErrorMessage(error));
  } finally {
    exporting.value = false;
  }
}

function onReplay(row: AgentApi.Run) {
  AntModal.confirm({
    title: '重放本次运行',
    content: h('div', { class: 'space-y-2 text-sm leading-6' }, [
      h(
        'p',
        '将沿用本次运行的原输入、Agent 与版本重新调用模型和工具，并新建会话、生成新的运行记录。',
      ),
      h(
        'p',
        { class: 'text-destructive' },
        '重放可能产生模型费用与副作用：例如再次查询数据、写入消息或触发其他工具操作，请确认后继续。',
      ),
      h(
        'p',
        { class: 'text-muted-foreground' },
        `原运行：${row.agentKey}（v${row.agentVersion}），Trace ID：${row.id}`,
      ),
    ]),
    okText: '确认重放',
    maskClosable: false,
    onOk: async () => {
      try {
        const result = await replayRun(row.id);
        message.success(
          `已新建会话 ${shortId(result.sessionId)} 与运行 ${shortId(result.runId)}`,
        );
        // 后端先返回、后台继续跑；拿到 sessionId 立即跳到工作台对应会话，不阻塞等待运行完成
        router.push({
          path: '/agent/workspace',
          query: { sessionId: result.sessionId },
        });
      } catch (error) {
        if (!isHandledHttpError(error)) message.error(readErrorMessage(error));
      }
    },
  });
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
      <label
        class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground"
      >
        <Switch v-model:checked="filters.failedSpanOnly" size="small" />
        只看含失败节点
      </label>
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
        class="rounded-lg border border-border bg-card p-3"
      >
        <div class="flex items-center gap-1 text-xs text-muted-foreground">
          {{ card.label }}
          <Tooltip :title="card.tip">
            <span class="cursor-help text-muted-foreground">?</span>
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
              :disabled="exporting"
              :loading="exporting"
              icon="vxe-icon-download"
              title="导出全部匹配记录 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #status="{ row }">
        <Tag :color="runStatusMeta(row.status).tag">
          {{ runStatusMeta(row.status).label }}
        </Tag>
      </template>
      <template #degraded="{ row }">
        <Tag v-if="row.degraded" :color="DEGRADED_META.tag">
          {{ DEGRADED_META.label }}
        </Tag>
        <span v-else class="text-xs text-muted-foreground">-</span>
      </template>
      <template #failedSpan="{ row }">
        <span
          v-if="row.failedSpanCount > 0"
          class="font-medium text-destructive"
        >
          {{ row.failedSpanCount }}
        </span>
        <span v-else class="text-muted-foreground">0</span>
      </template>
      <template #sessionId="{ row }">
        <span class="font-mono text-xs">{{ row.sessionId || '—' }}</span>
      </template>
      <template #errorCode="{ row }">
        <span v-if="row.errorCode" class="break-all text-destructive">{{
          row.errorCode
        }}</span>
        <span v-else class="text-xs text-muted-foreground">-</span>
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
        <Button
          v-access:code="'Agent:Workspace:Use'"
          size="small"
          type="link"
          @click="onReplay(row)"
        >
          重放
        </Button>
      </template>
    </Grid>
  </Page>
</template>
