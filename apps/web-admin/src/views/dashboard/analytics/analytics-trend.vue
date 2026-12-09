<script lang="ts" setup>
import type { DashboardTrendPoint } from '@vben/contracts';
import type { EchartsUIType } from '@vben/plugins/echarts';

import { nextTick, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { CHART_PRIMARY, CHART_SECONDARY } from './palette';

interface Props {
  items: DashboardTrendPoint[];
}

const props = defineProps<Props>();

const chartRef = ref<EchartsUIType>();
const { renderEcharts } = useEcharts(chartRef);

/** 按当前数据重绘折线图 */
async function render() {
  if (props.items.length === 0) return;
  await renderEcharts({
    grid: { bottom: 0, containLabel: true, left: '1%', right: '2%', top: 36 },
    legend: {
      data: ['登录次数', '操作次数'],
      icon: 'circle',
      itemGap: 16,
      itemWidth: 8,
      right: 0,
      textStyle: { fontSize: 12 },
      top: 0,
    },
    series: [
      {
        areaStyle: {
          color: {
            colorStops: [
              { color: 'rgba(90, 177, 239, 0.28)', offset: 0 },
              { color: 'rgba(90, 177, 239, 0.02)', offset: 1 },
            ],
            type: 'linear',
            x: 0,
            x2: 0,
            y: 0,
            y2: 1,
          },
        },
        data: props.items.map((item) => item.logins),
        emphasis: { focus: 'series' },
        itemStyle: { color: CHART_PRIMARY },
        lineStyle: { width: 2.5 },
        name: '登录次数',
        showSymbol: false,
        smooth: true,
        type: 'line',
      },
      {
        areaStyle: {
          color: {
            colorStops: [
              { color: 'rgba(1, 150, 128, 0.24)', offset: 0 },
              { color: 'rgba(1, 150, 128, 0.02)', offset: 1 },
            ],
            type: 'linear',
            x: 0,
            x2: 0,
            y: 0,
            y2: 1,
          },
        },
        data: props.items.map((item) => item.operations),
        emphasis: { focus: 'series' },
        itemStyle: { color: CHART_SECONDARY },
        lineStyle: { width: 2.5 },
        name: '操作次数',
        showSymbol: false,
        smooth: true,
        type: 'line',
      },
    ],
    tooltip: {
      axisPointer: { lineStyle: { color: CHART_PRIMARY, width: 1 } },
      trigger: 'axis',
    },
    xAxis: {
      axisTick: { show: false },
      boundaryGap: false,
      data: props.items.map((item) => item.date.slice(5)),
      type: 'category',
    },
    yAxis: {
      axisTick: { show: false },
      minInterval: 1,
      splitLine: { lineStyle: { type: 'dashed' } },
      type: 'value',
    },
  });
}

onMounted(render);

watch(
  () => props.items,
  async () => {
    await nextTick();
    await render();
  },
  { deep: true },
);
</script>

<template>
  <div class="relative">
    <EchartsUI ref="chartRef" height="18rem" />
    <div
      v-if="items.length === 0"
      class="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-foreground/50"
    >
      暂无数据
    </div>
  </div>
</template>
