<script lang="ts" setup>
import type { AnalysisOverviewItem } from '@vben/common-ui';

import type { SystemDashboardApi } from '#/api';

import { computed, onActivated, onMounted, ref } from 'vue';

import { AnalysisChartCard, AnalysisOverview } from '@vben/common-ui';

import { Button } from 'antdv-next';

import { getDashboardOverview } from '#/api';
import { message } from '#/utils/message';

import AnalyticsBrowsers from './analytics-browsers.vue';
import AnalyticsModules from './analytics-modules.vue';
import AnalyticsRecentOperations from './analytics-recent-operations.vue';
import AnalyticsTrend from './analytics-trend.vue';

const data = ref<null | SystemDashboardApi.Overview>(null);
const loading = ref(false);

/** 四个核心指标，全部来自后端聚合，不做估算 */
const overviewItems = computed<AnalysisOverviewItem[]>(() => {
  const kpi = data.value?.kpi;
  return [
    {
      icon: 'lucide:users',
      title: '用户总数',
      totalTitle: '今日新增',
      totalValue: kpi?.newUsersToday ?? 0,
      value: kpi?.totalUsers ?? 0,
    },
    {
      icon: 'lucide:radio',
      title: '在线会话',
      totalTitle: '在线用户',
      totalValue: kpi?.onlineUsers ?? 0,
      value: kpi?.onlineSessions ?? 0,
    },
    {
      icon: 'lucide:log-in',
      title: '今日登录',
      totalTitle: '失败次数',
      totalValue: kpi?.failedLoginsToday ?? 0,
      value: kpi?.loginsToday ?? 0,
    },
    {
      icon: 'lucide:activity',
      title: '今日操作',
      totalTitle: '失败次数',
      totalValue: kpi?.failedOperationsToday ?? 0,
      value: kpi?.operationsToday ?? 0,
    },
  ];
});

/** 加载概况；失败时保留上一次数据 */
async function load() {
  loading.value = true;
  try {
    data.value = await getDashboardOverview();
  } catch (error) {
    message.error((error as Error).message || '加载失败，请稍后重试');
  } finally {
    loading.value = false;
  }
}

onMounted(load);
onActivated(load);
</script>

<template>
  <div class="p-5">
    <div class="mb-3 flex items-center justify-between">
      <span class="text-sm text-foreground/60">
        统计截至 {{ data?.collectedAt ?? '-' }}
      </span>
      <Button :loading="loading" size="small" @click="load">刷新</Button>
    </div>

    <AnalysisOverview :items="overviewItems" />

    <AnalysisChartCard class="mt-5" title="近 14 天登录与操作趋势">
      <AnalyticsTrend :items="data?.trend ?? []" />
    </AnalysisChartCard>

    <div class="mt-5 w-full md:flex md:gap-4">
      <AnalysisChartCard
        class="mt-5 md:mt-0 md:w-1/3"
        title="登录浏览器来源（近 30 天）"
      >
        <AnalyticsBrowsers :items="data?.browsers ?? []" />
      </AnalysisChartCard>
      <AnalysisChartCard
        class="mt-5 md:mt-0 md:w-1/3"
        title="操作模块分布（近 30 天）"
      >
        <AnalyticsModules :items="data?.modules ?? []" />
      </AnalysisChartCard>
      <AnalysisChartCard class="mt-5 md:mt-0 md:w-1/3" title="最近操作">
        <AnalyticsRecentOperations :items="data?.recentOperations ?? []" />
      </AnalysisChartCard>
    </div>
  </div>
</template>
