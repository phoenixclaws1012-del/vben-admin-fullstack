<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { Select, Tag } from 'antdv-next';
import * as echarts from 'echarts';

import { getMetricUsageDashboard } from '#/api/agent';
import { message } from '#/utils/message';

/**
 * 指标调用看板。
 *
 * 只读审计聚合，不展示用户明细；日期按 Asia/Shanghai 切分，与对话侧
 * 的「近 7 天」口径一致。图表只渲染聚合后的次数，不接入业务数据。
 */
const days = ref(7);
const loading = ref(false);
const data = ref<AgentApi.MetricUsageDashboard | null>(null);
const chartRef = ref<HTMLDivElement>();
let chart: echarts.ECharts | null = null;
let observer: null | ResizeObserver = null;

const dayOptions = [
  { label: '近 7 天', value: 7 },
  { label: '近 14 天', value: 14 },
  { label: '近 30 天', value: 30 },
];

const cards = computed(() => {
  const total = data.value?.totalQueries ?? 0;
  const active = data.value?.activeMetrics ?? 0;
  const enabled = data.value?.enabledMetrics ?? 0;
  const zero = data.value?.zeroUsageMetrics ?? 0;
  return [
    { label: '窗口内取数', value: total, hint: '审计 agent.metric.query' },
    {
      label: '活跃指标',
      value: active,
      hint: `启用 ${enabled} 条中`,
    },
    {
      label: '零调用指标',
      value: zero,
      hint:
        enabled > 0
          ? `占启用 ${Math.round((zero / enabled) * 100)}%`
          : '暂无启用指标',
    },
    {
      label: '日均取数',
      value: Math.round((total / (data.value?.days ?? days.value)) * 10) / 10,
      hint: '按统计窗口均摊',
    },
  ];
});

async function load() {
  loading.value = true;
  try {
    data.value = await getMetricUsageDashboard(days.value);
    await nextTick();
    renderChart();
  } catch {
    message.error('加载调用看板失败');
  } finally {
    loading.value = false;
  }
}

function renderChart() {
  if (!chartRef.value || !data.value) return;
  chart ??= echarts.init(chartRef.value);
  chart.setOption(
    {
      grid: { bottom: 24, containLabel: true, left: 8, right: 16, top: 16 },
      series: [
        {
          areaStyle: { opacity: 0.12 },
          data: data.value.daily.map((item) => item.count),
          lineStyle: { width: 2 },
          name: '取数次数',
          showSymbol: false,
          smooth: true,
          type: 'line',
        },
      ],
      tooltip: { trigger: 'axis' },
      xAxis: {
        axisLabel: { color: '#8c8c8c', fontSize: 11 },
        axisLine: { lineStyle: { color: '#d9d9d9' } },
        boundaryGap: false,
        data: data.value.daily.map((item) => item.date.slice(5)),
        type: 'category',
      },
      yAxis: {
        axisLabel: { color: '#8c8c8c', fontSize: 11 },
        minInterval: 1,
        splitLine: { lineStyle: { color: '#f0f0f0' } },
        type: 'value',
      },
    },
    true,
  );
}

function formatShare(share: number) {
  return `${Math.round(share * 100)}%`;
}

onMounted(async () => {
  await load();
  if (chartRef.value) {
    observer = new ResizeObserver(() => chart?.resize());
    observer.observe(chartRef.value);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  chart?.dispose();
  chart = null;
});

watch(days, () => {
  void load();
});
</script>

<template>
  <div class="space-y-4 p-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-semibold">指标调用看板</h2>
        <p class="mt-1 text-xs text-muted-foreground">
          统计对话内 query_metric 的取数次数，按上海时区切分；不含试算与预览。
        </p>
      </div>
      <Select
        v-model:value="days"
        :options="dayOptions"
        class="w-32"
        @change="load"
      />
    </div>

    <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <div
        v-for="card in cards"
        :key="card.label"
        class="rounded-lg border border-border/60 bg-card p-4"
      >
        <div class="text-xs text-muted-foreground">{{ card.label }}</div>
        <div class="mt-2 text-2xl font-semibold">{{ card.value }}</div>
        <div class="mt-1 text-xs text-muted-foreground">{{ card.hint }}</div>
      </div>
    </div>

    <div class="rounded-lg border border-border/60 bg-card p-4">
      <div class="mb-2 flex items-center justify-between">
        <h3 class="text-sm font-medium">每日取数趋势</h3>
        <span class="text-xs text-muted-foreground">单位：次</span>
      </div>
      <div ref="chartRef" class="h-72 w-full"></div>
    </div>

    <div class="grid gap-4 xl:grid-cols-2">
      <div class="rounded-lg border border-border/60 bg-card p-4">
        <h3 class="text-sm font-medium">Top 指标</h3>
        <div
          v-if="!data?.top.length"
          class="mt-3 text-xs text-muted-foreground"
        >
          窗口内暂无取数记录
        </div>
        <div v-else class="mt-3 space-y-3">
          <div v-for="item in data.top" :key="item.key">
            <div class="flex items-center justify-between gap-2 text-sm">
              <span class="truncate">{{ item.name }}</span>
              <span class="text-xs text-muted-foreground">
                {{ item.count }} 次 · {{ formatShare(item.share) }}
              </span>
            </div>
            <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                class="h-full rounded-full bg-primary"
                :style="{ width: `${Math.max(4, item.share * 100)}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div class="rounded-lg border border-border/60 bg-card p-4">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-medium">零调用指标</h3>
          <Tag>{{ data?.zeroUsageMetrics ?? 0 }}</Tag>
        </div>
        <div
          v-if="!data?.zeroUsage.length"
          class="mt-3 text-xs text-muted-foreground"
        >
          所有启用指标都有调用
        </div>
        <div v-else class="mt-3 flex flex-wrap gap-2">
          <Tag v-for="item in data.zeroUsage" :key="item.key" color="orange">
            {{ item.name }}
          </Tag>
        </div>
        <p class="mt-3 text-xs text-muted-foreground">
          零调用不代表口径错误；可能是路由未命中、问题不涉及该指标，或指标刚上线。
        </p>
      </div>
    </div>

    <div v-if="loading" class="text-xs text-muted-foreground">加载中…</div>
  </div>
</template>
