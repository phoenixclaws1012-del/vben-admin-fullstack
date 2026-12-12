<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, DateRangePicker, Empty, Input, Select, Tag } from 'antdv-next';
import dayjs from 'dayjs';

import { getFeedbackList, getFeedbackSummary } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { DRAWER_WIDTH } from '../../shared/layout';
import FeedbackDetailModal from './feedback-detail-modal.vue';
import {
  FEEDBACK_REASON_LABELS,
  FEEDBACK_STATUS_META,
  formatUpRate,
} from './feedback-meta';

/**
 * 质量反馈抽屉。
 *
 * 运营按评分、状态、Agent 与时间筛选，默认展示全部反馈；点「待处理差评」
 * 可一键切到负反馈待处理队列。详情里能看到当时的问答快照并推进处理状态。
 */
interface FeedbackFilters {
  agentKey?: string;
  range?: [Dayjs, Dayjs] | null;
  rating?: AgentApi.Feedback['rating'];
  status?: AgentApi.Feedback['status'];
}

const items = ref<AgentApi.Feedback[]>([]);
const total = ref(0);
const summary = ref<AgentApi.FeedbackSummary | null>(null);
const loading = ref(false);
const failed = ref(false);
const filters = ref<FeedbackFilters>({});
const page = ref(1);
const pageSize = 10;
const detailModal = ref<InstanceType<typeof FeedbackDetailModal>>();

const ratingOptions = [
  { label: '全部评分', value: '' },
  { label: '好评', value: 'up' },
  { label: '差评', value: 'down' },
];

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '待处理', value: 'open' },
  { label: '已处理', value: 'resolved' },
  { label: '已忽略', value: 'dismissed' },
];

const upRateText = computed(() => formatUpRate(summary.value?.upRate));

const totalPages = computed(() =>
  Math.max(1, Math.ceil(total.value / pageSize)),
);

const cards = computed(() => [
  { label: '总反馈', value: summary.value?.total ?? 0 },
  { label: '好评率', value: upRateText.value },
  { label: '待处理负反馈', value: summary.value?.open ?? 0 },
  {
    label: '负反馈原因 Top',
    value: summary.value?.byReason[0]
      ? `${
          FEEDBACK_REASON_LABELS[summary.value.byReason[0].reasonCode] ??
          summary.value.byReason[0].reasonCode
        } ${summary.value.byReason[0].count}`
      : '—',
  },
]);

const [Drawer, drawerApi] = useVbenDrawer({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    filters.value = {};
    page.value = 1;
    load();
  },
});

/** 列表与汇总共用同一组条件，保证卡片口径与表格一致 */
function buildParams() {
  return {
    agentKey: filters.value.agentKey?.trim() || undefined,
    endTime: filters.value.range?.[1]
      ? filters.value.range[1].endOf('day').toISOString()
      : undefined,
    rating: filters.value.rating,
    startTime: filters.value.range?.[0]
      ? filters.value.range[0].startOf('day').toISOString()
      : undefined,
    status: filters.value.status,
  };
}

async function load() {
  loading.value = true;
  failed.value = false;
  const params = buildParams();
  try {
    const [list, nextSummary] = await Promise.all([
      getFeedbackList({ ...params, page: page.value, pageSize }),
      getFeedbackSummary(params),
    ]);
    items.value = list.items;
    total.value = list.total;
    summary.value = nextSummary;
  } catch (error) {
    failed.value = true;
    if (!isHandledHttpError(error)) message.error('反馈加载失败，请稍后重试');
  } finally {
    loading.value = false;
  }
}

function onQuery() {
  page.value = 1;
  load();
}

function onReset() {
  filters.value = {};
  page.value = 1;
  load();
}

function onPendingNegative() {
  filters.value = { rating: 'down', status: 'open' };
  page.value = 1;
  load();
}

function changePage(next: number) {
  page.value = Math.min(Math.max(1, next), totalPages.value);
  load();
}

function onDetail(row: AgentApi.Feedback) {
  detailModal.value?.show(row);
}

function onUpdated(row: AgentApi.Feedback) {
  const index = items.value.findIndex((item) => item.id === row.id);
  if (index !== -1) items.value[index] = row;
  load();
}

function show() {
  drawerApi.open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :class="DRAWER_WIDTH.lg" title="质量反馈">
    <div class="flex flex-col gap-3">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div
          v-for="card in cards"
          :key="card.label"
          class="rounded-lg border border-border bg-card p-3"
        >
          <div class="text-xs text-muted-foreground">{{ card.label }}</div>
          <div class="mt-1 truncate text-lg font-semibold">
            {{ card.value }}
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Input
          v-model:value="filters.agentKey"
          allow-clear
          class="w-40"
          placeholder="Agent key"
          @press-enter="onQuery"
        />
        <Select
          v-model:value="filters.rating"
          allow-clear
          class="w-32"
          :options="ratingOptions"
          placeholder="全部评分"
          @change="onQuery"
        />
        <Select
          v-model:value="filters.status"
          allow-clear
          class="w-32"
          :options="statusOptions"
          placeholder="全部状态"
          @change="onQuery"
        />
        <DateRangePicker
          v-model:value="filters.range"
          class="w-72"
          @change="onQuery"
        />
        <Button @click="onQuery">查询</Button>
        <Button @click="onReset">重置</Button>
        <Button type="link" @click="onPendingNegative">待处理差评</Button>
      </div>

      <div
        class="max-h-[calc(100vh-330px)] overflow-auto rounded-lg border border-border"
      >
        <table class="w-full min-w-[900px] text-sm">
          <thead class="sticky top-0 bg-muted text-left text-muted-foreground">
            <tr>
              <th class="px-3 py-2 font-medium">时间</th>
              <th class="px-3 py-2 font-medium">Agent</th>
              <th class="px-3 py-2 font-medium">评分</th>
              <th class="px-3 py-2 font-medium">问题</th>
              <th class="px-3 py-2 font-medium">备注</th>
              <th class="px-3 py-2 font-medium">状态</th>
              <th class="px-3 py-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td
                class="px-3 py-10 text-center text-muted-foreground"
                colspan="7"
              >
                加载中…
              </td>
            </tr>
            <tr v-else-if="failed">
              <td
                class="px-3 py-10 text-center text-muted-foreground"
                colspan="7"
              >
                加载失败，请稍后重试
              </td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td class="px-3 py-10 text-center" colspan="7">
                <Empty description="暂无反馈" />
              </td>
            </tr>
            <template v-else>
              <tr
                v-for="row in items"
                :key="row.id"
                class="border-t border-border align-top"
              >
                <td
                  class="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground"
                >
                  {{ dayjs(row.createTime).format('MM-DD HH:mm') }}
                </td>
                <td class="px-3 py-2">
                  <div class="max-w-32 truncate">{{ row.agentKey }}</div>
                  <div class="text-xs text-muted-foreground">
                    v{{ row.agentVersion }}
                  </div>
                </td>
                <td class="px-3 py-2">
                  <Tag :color="row.rating === 'up' ? 'green' : 'red'">
                    {{ row.rating === 'up' ? '好评' : '差评' }}
                  </Tag>
                  <div
                    v-if="row.reasonCode"
                    class="mt-1 text-xs text-muted-foreground"
                  >
                    {{
                      FEEDBACK_REASON_LABELS[row.reasonCode] ?? row.reasonCode
                    }}
                  </div>
                </td>
                <td class="max-w-72 px-3 py-2">
                  <div class="truncate" :title="row.question">
                    {{ row.question }}
                  </div>
                </td>
                <td class="max-w-48 px-3 py-2">
                  <div v-if="row.comment" class="truncate" :title="row.comment">
                    {{ row.comment }}
                  </div>
                  <span v-else class="text-xs text-muted-foreground">—</span>
                </td>
                <td class="px-3 py-2">
                  <Tag :color="FEEDBACK_STATUS_META[row.status].color">
                    {{ FEEDBACK_STATUS_META[row.status].label }}
                  </Tag>
                </td>
                <td class="whitespace-nowrap px-3 py-2">
                  <Button size="small" type="link" @click="onDetail(row)">
                    详情
                  </Button>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>

      <div
        class="flex items-center justify-between text-xs text-muted-foreground"
      >
        <span>共 {{ total }} 条</span>
        <div class="flex items-center gap-2">
          <Button
            :disabled="page <= 1 || loading"
            size="small"
            @click="changePage(page - 1)"
          >
            上一页
          </Button>
          <span>{{ page }} / {{ totalPages }}</span>
          <Button
            :disabled="page >= totalPages || loading"
            size="small"
            @click="changePage(page + 1)"
          >
            下一页
          </Button>
        </div>
      </div>
    </div>

    <FeedbackDetailModal ref="detailModal" @updated="onUpdated" />
  </Drawer>
</template>
