<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, DateRangePicker, Input, Select, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getAuditLogList } from '#/api/agent';
import { createDateRangeCodec } from '#/utils/date-range-codec';

import AgentJsonViewer from '../shared/agent-json-viewer.vue';

/**
 * Agent 变更记录（只读审计）。
 *
 * 一行一次配置 / 运维操作：before/after 是字段级 diff，已在后端脱敏
 * （prompt 只存长度 + 摘要，密钥掩码）；行展开查看脱敏前后快照与请求来源。
 */
interface AuditFilters {
  action?: string;
  actorId?: string;
  range?: [Dayjs, Dayjs] | null;
  resourceKey?: string;
  resourceType?: string;
}

const filters = ref<AuditFilters>({});

const resourceOptions = [
  { label: '定义', value: 'definition' },
  { label: '评测用例', value: 'eval_case' },
  { label: '工具', value: 'tool' },
  { label: '模型', value: 'model' },
  { label: '供应商', value: 'provider' },
  { label: '指标', value: 'metric' },
  { label: '知识库', value: 'knowledge' },
];

const actionOptions = [
  { label: '创建定义', value: 'agent.definition.create' },
  { label: '更新定义', value: 'agent.definition.update' },
  { label: '发布定义', value: 'agent.definition.publish' },
  { label: '下线定义', value: 'agent.definition.unpublish' },
  { label: '删除版本', value: 'agent.definition.delete_version' },
  { label: '删除全部版本', value: 'agent.definition.delete_all_versions' },
  { label: '创建用例', value: 'agent.eval_case.create' },
  { label: '更新用例', value: 'agent.eval_case.update' },
  { label: '删除用例', value: 'agent.eval_case.delete' },
  { label: '更新工具', value: 'agent.tool.update' },
  { label: '创建模型', value: 'agent.model.create' },
  { label: '更新模型', value: 'agent.model.update' },
  { label: '删除模型', value: 'agent.model.delete' },
  { label: '测试模型', value: 'agent.model.test' },
  { label: '创建供应商', value: 'agent.provider.create' },
  { label: '更新供应商', value: 'agent.provider.update' },
  { label: '创建指标', value: 'agent.metric.create' },
  { label: '更新指标', value: 'agent.metric.update' },
  { label: '删除指标', value: 'agent.metric.delete' },
  { label: '试算指标', value: 'agent.metric.test' },
  { label: '上传文档', value: 'agent.knowledge.upload' },
  { label: '重建索引', value: 'agent.knowledge.reindex' },
  { label: '删除文档', value: 'agent.knowledge.delete' },
];

const actionLabel = (action: string) =>
  actionOptions.find((item) => item.value === action)?.label ?? action;

const resourceLabel = (resourceType: string) =>
  resourceOptions.find((item) => item.value === resourceType)?.label ??
  resourceType;

/** 复用日期区间编解码：Dayjs 区间转 ISO 闭区间 startTime / endTime */
const rangeCodec = createDateRangeCodec<{
  range?: [Dayjs, Dayjs];
}>()({
  endField: 'endTime',
  rangeField: 'range',
  startField: 'startTime',
  withTime: false,
});

function buildQuery() {
  const { endTime, startTime } = rangeCodec.encode({
    range: filters.value.range ?? undefined,
  });
  return {
    action: filters.value.action || undefined,
    actorId: filters.value.actorId || undefined,
    endTime,
    resourceKey: filters.value.resourceKey || undefined,
    resourceType: filters.value.resourceType || undefined,
    startTime,
  };
}

const columns = [
  {
    type: 'expand',
    width: 48,
    slots: { default: 'expand' },
  },
  {
    field: 'createdAt',
    slots: { default: 'createdAt' },
    title: '时间',
    width: 170,
  },
  {
    field: 'actorName',
    slots: { default: 'actor' },
    title: '操作人',
    minWidth: 120,
  },
  {
    field: 'action',
    slots: { default: 'action' },
    title: '动作',
    minWidth: 150,
  },
  {
    field: 'resourceType',
    slots: { default: 'resourceType' },
    title: '资源',
    width: 110,
  },
  {
    field: 'resourceKey',
    slots: { default: 'resourceKey' },
    title: 'Key',
    minWidth: 160,
  },
  {
    field: 'summary',
    slots: { default: 'summary' },
    title: '变更摘要',
    minWidth: 220,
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
          const result = await getAuditLogList({
            ...buildQuery(),
            page: page.currentPage,
            pageSize: page.pageSize,
          });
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
  } as VxeTableGridOptions<AgentApi.AuditLog>,
});

/** 筛选变化后回到第 1 页 */
function onFilterChange() {
  gridApi.query({ currentPage: 1 });
}

function onReset() {
  filters.value = {};
  gridApi.reload({ currentPage: 1 });
}

function formatTime(value: string) {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

/** 变更字段摘要：合并 before/after 两侧出现过的字段名 */
function summaryText(row: AgentApi.AuditLog) {
  const keys = new Set([
    ...Object.keys(row.before ?? {}),
    ...Object.keys(row.after ?? {}),
  ]);
  return keys.size > 0 ? [...keys].join('、') : '无字段变化';
}
</script>

<template>
  <Page auto-content-height>
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <Select
        v-model:value="filters.resourceType"
        allow-clear
        class="w-36"
        :options="resourceOptions"
        placeholder="全部资源"
        @change="onFilterChange"
      />
      <Input
        v-model:value="filters.resourceKey"
        allow-clear
        class="w-48"
        placeholder="资源 Key"
        @change="onFilterChange"
      />
      <Input
        v-model:value="filters.actorId"
        allow-clear
        class="w-40"
        placeholder="操作人 ID"
        @change="onFilterChange"
      />
      <Select
        v-model:value="filters.action"
        allow-clear
        class="w-44"
        :options="actionOptions"
        placeholder="全部动作"
        show-search
        @change="onFilterChange"
      />
      <DateRangePicker
        v-model:value="filters.range"
        class="w-72"
        @change="onFilterChange"
      />
      <Button @click="onReset">重置</Button>
    </div>

    <Grid table-title="变更记录">
      <template #expand="{ row }">
        <div class="grid gap-3 p-3 md:grid-cols-2">
          <div>
            <div class="mb-1 text-xs text-muted-foreground">变更前</div>
            <AgentJsonViewer empty-text="无（新增）" :value="row.before" />
          </div>
          <div>
            <div class="mb-1 text-xs text-muted-foreground">变更后</div>
            <AgentJsonViewer empty-text="无（删除）" :value="row.after" />
          </div>
        </div>
        <div
          class="flex flex-wrap gap-4 px-3 pb-3 text-xs text-muted-foreground"
        >
          <span>IP：{{ row.ip ?? '—' }}</span>
          <span>请求 ID：{{ row.requestId ?? '—' }}</span>
        </div>
      </template>

      <template #createdAt="{ row }">
        <span>{{ formatTime(row.createdAt) }}</span>
      </template>

      <template #actor="{ row }">
        <span>{{ row.actorName || row.actorId || '系统' }}</span>
      </template>

      <template #action="{ row }">
        <Tag>{{ actionLabel(row.action) }}</Tag>
      </template>

      <template #resourceType="{ row }">
        <Tag>{{ resourceLabel(row.resourceType) }}</Tag>
      </template>

      <template #resourceKey="{ row }">
        <span>{{ row.resourceKey || '—' }}</span>
      </template>

      <template #summary="{ row }">
        <span class="text-muted-foreground">{{ summaryText(row) }}</span>
      </template>
    </Grid>
  </Page>
</template>
