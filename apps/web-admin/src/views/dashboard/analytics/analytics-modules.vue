<script lang="ts" setup>
import type { DashboardDistributionItem } from '@vben/contracts';
import type { EchartsUIType } from '@vben/plugins/echarts';

import { nextTick, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { moduleLabel } from './labels';
import { CHART_PRIMARY } from './palette';

interface Props {
  items: DashboardDistributionItem[];
}

const props = defineProps<Props>();

const chartRef = ref<EchartsUIType>();
const { renderEcharts } = useEcharts(chartRef);

/** 按当前数据重绘横向柱状图 */
async function render() {
  if (props.items.length === 0) return;
  const top = props.items.slice(0, 8);
  await renderEcharts({
    grid: { bottom: 0, containLabel: true, left: '1%', right: '8%', top: 8 },
    series: [
      {
        barMaxWidth: 12,
        data: top.map((item) => item.value),
        itemStyle: {
          borderRadius: [0, 6, 6, 0],
          color: {
            colorStops: [
              { color: CHART_PRIMARY, offset: 0 },
              { color: 'rgba(90, 177, 239, 0.35)', offset: 1 },
            ],
            type: 'linear',
            x: 0,
            x2: 1,
            y: 0,
            y2: 0,
          },
        },
        name: '操作次数',
        showBackground: true,
        backgroundStyle: {
          borderRadius: [0, 6, 6, 0],
          color: 'rgba(128, 128, 128, 0.08)',
        },
        type: 'bar',
      },
    ],
    tooltip: {
      formatter: '{b}：{c} 次',
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    xAxis: { axisTick: { show: false }, type: 'value' },
    yAxis: {
      axisTick: { show: false },
      data: top.map((item) => moduleLabel(item.name)),
      inverse: true,
      type: 'category',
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
    <EchartsUI ref="chartRef" height="16rem" />
    <div
      v-if="items.length === 0"
      class="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-foreground/50"
    >
      暂无数据
    </div>
  </div>
</template>
