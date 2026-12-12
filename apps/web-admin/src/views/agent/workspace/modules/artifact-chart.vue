<script lang="ts" setup>
import type { AgentChartSpec } from '@vben/contracts';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import * as echarts from 'echarts';

/**
 * 图表 artifact 渲染。
 *
 * 后端只给「维度 + 序列 + 图形类型」的极简 spec，ECharts option 在这里拼，
 * 模型没有机会直接下发 option，也就不会出现注入或不可控配置。
 * 容器高度按图表类型与类目数自适应；类目多/标签长时纵向柱状转横向条形，
 * 坐标轴标签自动间隔 + 截断 + 旋转，避免标签互相压住。
 */
const props = defineProps<{ spec: AgentChartSpec }>();

const container = ref<HTMLDivElement>();
let chart: echarts.ECharts | null = null;
let observer: null | ResizeObserver = null;

/** 标签截断长度 */
const MAX_LABEL = 10;
/** 纵向柱状转横向条形的类目数阈值 */
const HORIZONTAL_COUNT = 8;
/** 超过该字符长度视为长标签 */
const LONG_LABEL = 8;

function truncate(label: unknown): string {
  const text = String(label ?? '');
  return text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL)}…` : text;
}

const longestLabel = computed(() =>
  Math.max(...props.spec.categories.map((c) => String(c).length), 0),
);

/** 类目多或标签长时，横向条形更易读 */
const isHorizontal = computed(
  () =>
    props.spec.markType === 'bar' &&
    (props.spec.categories.length > HORIZONTAL_COUNT ||
      longestLabel.value > LONG_LABEL),
);

const chartHeight = computed(() => {
  if (props.spec.markType === 'pie') return 320;
  if (isHorizontal.value) {
    return Math.max(220, props.spec.categories.length * 36);
  }
  return 280;
});

function buildOption(spec: AgentChartSpec): echarts.EChartsOption {
  if (spec.markType === 'pie') {
    return {
      series: [
        {
          avoidLabelOverlap: true,
          data: spec.categories.map((name, index) => ({
            name,
            value: spec.series[0]?.data[index] ?? 0,
          })),
          label: {
            formatter: (params) => truncate(params.name),
          },
          radius: ['40%', '68%'],
          type: 'pie',
        },
      ],
      tooltip: { trigger: 'item' },
    };
  }

  const rotate = spec.categories.length > 6 && !isHorizontal.value ? 30 : 0;

  const baseGrid = {
    bottom: isHorizontal.value ? 16 : 32,
    containLabel: true,
    left: 16,
    right: 16,
    top: 24,
  };

  const series: echarts.SeriesOption[] = spec.series.map((item) => ({
    barMaxWidth: 32,
    data: item.data,
    name: item.name,
    smooth: spec.markType === 'line',
    type: spec.markType === 'line' ? ('line' as const) : ('bar' as const),
  }));

  if (isHorizontal.value) {
    return {
      grid: baseGrid,
      series,
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'value' },
      yAxis: {
        axisLabel: { formatter: truncate, interval: 'auto' },
        data: spec.categories,
        type: 'category',
      },
    };
  }

  return {
    grid: baseGrid,
    series,
    tooltip: { trigger: 'axis' },
    xAxis: {
      axisLabel: {
        formatter: truncate,
        interval: 'auto',
        rotate,
      },
      data: spec.categories,
      type: 'category',
    },
    yAxis: { type: 'value' },
  };
}

function render() {
  if (!container.value) return;
  chart ??= echarts.init(container.value);
  chart.setOption(buildOption(props.spec), true);
}

function resize() {
  chart?.resize();
}

onMounted(() => {
  render();
  if (!container.value) return;
  observer = new ResizeObserver(resize);
  observer.observe(container.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  chart?.dispose();
  chart = null;
});

watch(() => props.spec, render, { deep: true });
</script>

<template>
  <div
    ref="container"
    class="w-full"
    :style="{ height: `${chartHeight}px` }"
  ></div>
</template>
