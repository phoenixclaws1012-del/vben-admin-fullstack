<script lang="ts" setup>
import type { DashboardDistributionItem } from '@vben/contracts';
import type { EchartsUIType } from '@vben/plugins/echarts';

import { nextTick, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { CHART_COLORS } from './palette';

interface Props {
  items: DashboardDistributionItem[];
}

const props = defineProps<Props>();

const chartRef = ref<EchartsUIType>();
const { renderEcharts } = useEcharts(chartRef);

/** 按当前数据重绘饼图 */
async function render() {
  if (props.items.length === 0) return;
  await renderEcharts({
    color: CHART_COLORS,
    legend: {
      bottom: 0,
      icon: 'circle',
      itemGap: 16,
      itemWidth: 8,
      left: 'center',
      textStyle: { fontSize: 12 },
    },
    series: [
      {
        avoidLabelOverlap: true,
        data: props.items,
        emphasis: {
          itemStyle: { shadowBlur: 12, shadowColor: 'rgba(0,0,0,0.35)' },
          label: { fontSize: 13, fontWeight: 'bold', show: true },
        },
        itemStyle: {
          borderColor: 'transparent',
          borderRadius: 8,
          borderWidth: 3,
        },
        label: { show: false },
        labelLine: { show: false },
        name: '浏览器',
        radius: ['48%', '72%'],
        type: 'pie',
      },
    ],
    tooltip: {
      formatter: '{b}：{c} 次（{d}%）',
      trigger: 'item',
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
