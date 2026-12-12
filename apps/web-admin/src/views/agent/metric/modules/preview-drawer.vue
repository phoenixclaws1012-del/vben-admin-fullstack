<script lang="ts" setup>
import type {
  AgentMetricPreviewResult,
  MetricComparison,
  MetricGrain,
} from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Button, DateRangePicker, Empty, Select } from 'antdv-next';
import dayjs from 'dayjs';

import { previewMetric } from '#/api/agent';

import AgentJsonViewer from '../../shared/agent-json-viewer.vue';
import { DRAWER_WIDTH } from '../../shared/layout';

/**
 * 指标上线前试算抽屉。
 *
 * 只选日期范围与分组维度，SQL 由后端按指标定义拼出；结果有行用动态列表格展示，
 * 0 行用 Empty 说明，另可切换查看原始 JSON。提交中禁用按钮防连点，错误只展示
 * 后端稳定文案，不透出堆栈或 SQL。
 */
const metric = ref<AgentApi.Metric | null>(null);
const range = ref<[dayjs.Dayjs, dayjs.Dayjs]>([
  dayjs().subtract(6, 'day').startOf('day'),
  dayjs().endOf('day'),
]);
const dimension = ref('');
const grain = ref<'' | MetricGrain>('');
const comparison = ref<MetricComparison>('none');
const result = ref<AgentMetricPreviewResult | null>(null);
const runError = ref('');
const loading = ref(false);
const showRaw = ref(false);

const dimensionOptions = computed(() => [
  { label: '不分组', value: '' },
  ...(metric.value?.dimensions ?? []).map((item) => ({
    label: item,
    value: item,
  })),
]);

const grainOptions = [
  { label: '不拆时间', value: '' },
  { label: '按日', value: 'day' },
  { label: '按周', value: 'week' },
  { label: '按月', value: 'month' },
];

const comparisonOptions = [
  { label: '不对比', value: 'none' },
  { label: '上一周期', value: 'previous_period' },
  { label: '去年同期', value: 'previous_year' },
];

/** 周期对比只对总量开放：分组或拆时间后没有单一当前值 */
const comparisonDisabled = computed(
  () => Boolean(dimension.value) || Boolean(grain.value),
);

/** 对比结果文案：抑制时只说明原因，不透出可反推的数值 */
const comparisonText = computed(() => {
  const item = result.value?.comparison;
  if (!item) return '';
  if (item.suppressed) {
    return `${item.label}（${item.from} ~ ${item.to}）样本不足，未展示对比值`;
  }
  const delta =
    item.delta === null ? '—' : `${item.delta > 0 ? '+' : ''}${item.delta}`;
  const pct =
    item.deltaPct === null
      ? ''
      : `（${item.deltaPct > 0 ? '+' : ''}${item.deltaPct}%）`;
  return `${item.label}（${item.from} ~ ${item.to}）：${item.previousValue}，变化 ${delta}${pct}`;
});

/** 粒度与维度互斥，切换时清掉另一个，避免提交后才报错 */
function onGrainChange(value: '' | MetricGrain) {
  grain.value = value;
  if (value) {
    dimension.value = '';
    comparison.value = 'none';
  }
}

function onDimensionChange(value: string) {
  dimension.value = value;
  if (value) {
    grain.value = '';
    comparison.value = 'none';
  }
}

/** 0 行时区分「确实没数据」和「有数据但都被披露策略隐藏」 */
const emptyDescription = computed(() =>
  result.value && result.value.suppressedCount > 0
    ? '结果均因样本不足被隐藏'
    : '该时间范围内没有数据',
);

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Metric>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    metric.value = data;
    dimension.value = '';
    grain.value = '';
    comparison.value = 'none';
    result.value = null;
    runError.value = '';
    loading.value = false;
    showRaw.value = false;
    range.value = [
      dayjs().subtract(6, 'day').startOf('day'),
      dayjs().endOf('day'),
    ];
  },
});

/** 从请求错误里取可读线索；拦截器已弹过全局提示，这里做抽屉内展示 */
function extractError(caught: unknown): string {
  const data = (caught as { response?: { data?: Record<string, unknown> } })
    ?.response?.data;
  const message =
    typeof (data?.error ?? data?.message) === 'string'
      ? String(data?.error ?? data?.message)
      : '';
  return message || '试算请求失败，请稍后重试';
}

async function onRun() {
  if (!metric.value || loading.value) return;
  runError.value = '';
  result.value = null;
  loading.value = true;
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    result.value = await previewMetric(metric.value.id, {
      from: range.value[0].format('YYYY-MM-DD'),
      to: range.value[1].format('YYYY-MM-DD'),
      ...(dimension.value ? { dimension: dimension.value } : {}),
      ...(grain.value ? { grain: grain.value } : {}),
      ...(comparison.value === 'none' ? {} : { comparison: comparison.value }),
      ...(timezone ? { timezone } : {}),
    });
  } catch (error) {
    runError.value = extractError(error);
  } finally {
    loading.value = false;
  }
}

/** 单元格格式化：空值占位，对象转字符串 */
function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function show(row: AgentApi.Metric) {
  drawerApi.setData(row).open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :footer="false" :class="DRAWER_WIDTH.md" title="指标试算">
    <div class="flex flex-col gap-3">
      <p v-if="metric" class="text-sm text-muted-foreground">
        「{{ metric.name }}」（{{
          metric.key
        }}）按当前数据范围只读试算一次，最多返回 {{ grain ? 90 : 20 }} 行、超时
        3 秒，不会写库
      </p>

      <div class="flex flex-wrap items-center gap-3">
        <DateRangePicker v-model:value="range" class="w-72" />
        <Select
          v-model:value="dimension"
          class="w-40"
          :disabled="Boolean(grain)"
          :options="dimensionOptions"
          @change="onDimensionChange"
        />
        <Select
          v-model:value="grain"
          class="w-32"
          :disabled="Boolean(dimension)"
          :options="grainOptions"
          @change="onGrainChange"
        />
        <Select
          v-model:value="comparison"
          class="w-32"
          :disabled="comparisonDisabled"
          :options="comparisonOptions"
        />
        <Button
          :disabled="loading"
          :loading="loading"
          type="primary"
          @click="onRun"
        >
          {{ loading ? '试算中…' : '试算' }}
        </Button>
      </div>

      <Alert v-if="runError" type="error" show-icon :message="runError" />

      <template v-if="result">
        <Alert
          v-if="result.comparison"
          :type="result.comparison.suppressed ? 'warning' : 'info'"
          show-icon
          :message="comparisonText"
        />
        <Alert
          v-if="result.suppressedCount > 0"
          type="info"
          show-icon
          :message="
            result.note ?? `${result.suppressedCount} 个分组因样本不足未展示`
          "
        />
        <Empty v-if="result.rowCount === 0" :description="emptyDescription" />
        <div v-else class="overflow-auto rounded border border-border">
          <table class="w-full text-xs">
            <thead>
              <tr class="bg-muted">
                <th
                  v-for="col in result.columns"
                  :key="col"
                  class="px-3 py-2 text-left font-medium"
                >
                  {{ col }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, rowIndex) in result.rows"
                :key="rowIndex"
                class="border-t border-border"
              >
                <td
                  v-for="col in result.columns"
                  :key="col"
                  class="px-3 py-2 text-muted-foreground"
                >
                  {{ formatCell(row[col]) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex items-center gap-2">
          <Button size="small" type="link" @click="showRaw = !showRaw">
            {{ showRaw ? '隐藏原始结果' : '查看原始结果' }}
          </Button>
          <span class="text-xs text-muted-foreground">
            共 {{ result.rowCount }} 行<span v-if="result.suppressedCount > 0">，{{ result.suppressedCount }} 个分组因样本不足未展示</span>
          </span>
        </div>
        <AgentJsonViewer
          v-if="showRaw"
          :value="result"
          :expand-depth="2"
          max-height="320px"
        />
      </template>
      <Empty v-else-if="!runError" description="选择日期范围后点击「试算」" />
    </div>
  </Drawer>
</template>
