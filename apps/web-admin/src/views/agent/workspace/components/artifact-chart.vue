<script lang="ts" setup>
import type { AgentChartSpec } from '@vben/contracts';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import * as echarts from 'echarts';

/**
 * 图表 artifact 渲染。
 *
 * 后端只给「维度 + 序列 + 图形类型」的极简 spec，ECharts option 在这里拼，
 * 模型没有机会直接下发 option，也就不会出现注入或不可控配置。
 */
const props = defineProps<{ spec: AgentChartSpec }>();

const container = ref<HTMLDivElement>();
let chart: echarts.ECharts | null = null;

function buildOption(spec: AgentChartSpec): echarts.EChartsOption {
  if (spec.markType === 'pie') {
    return {
      series: [
        {
          data: spec.categories.map((name, index) => ({
            name,
            value: spec.series[0]?.data[index] ?? 0,
          })),
          radius: ['40%', '68%'],
          type: 'pie',
        },
      ],
      tooltip: { trigger: 'item' },
    };
  }
  return {
    grid: { bottom: 32, containLabel: true, left: 16, right: 16, top: 24 },
    series: spec.series.map((item) => ({
      barMaxWidth: 32,
      data: item.data,
      name: item.name,
      type: spec.markType === 'line' ? 'line' : 'bar',
      smooth: spec.markType === 'line',
    })),
    tooltip: { trigger: 'axis' },
    xAxis: {
      axisLabel: { interval: 0, rotate: spec.categories.length > 6 ? 30 : 0 },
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
  window.addEventListener('resize', resize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize);
  chart?.dispose();
  chart = null;
});

watch(() => props.spec, render, { deep: true });
</script>

<template>
  <div ref="container" class="h-64 w-full"></div>
</template>
