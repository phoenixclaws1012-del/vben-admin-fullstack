<script lang="ts" setup>
import type { MetricFilterValues } from './model';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page, useVbenModal } from '@vben/common-ui';
import { IconifyIcon, Plus } from '@vben/icons';

import { Button, Switch, Tag, Tooltip } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { deleteMetric, getMetricList, updateMetric } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { MODAL_WIDTH } from '../shared/layout';
import { enabledMeta } from '../shared/status';
import {
  DIMENSIONS_HELP,
  EXPRESSION_HELP,
  metricExportColumns,
  SCOPE_TAG_LABELS,
  useMetricColumns,
  useMetricFilterSchema,
} from './data';
import { buildDeleteSummary, filterMetrics } from './model';
import MetricForm from './modules/metric-form.vue';
import PreviewDrawer from './modules/preview-drawer.vue';

/**
 * 指标目录。
 *
 * 表达式 / 取数表 / 列名的白名单规则在后端取数生成 SQL 时校验，
 * 帮助文案与 apps/api/src/modules/agent-tools/metric-sql.guard.ts 保持一致。
 */
const rows = ref<AgentApi.Metric[]>([]);
const deleteTarget = ref<AgentApi.Metric | null>(null);
/** 正在切换启停的指标 id，防止连点 */
const toggling = ref<Set<string>>(new Set());
/** 试算抽屉实例 */
const previewDrawer = ref<InstanceType<typeof PreviewDrawer> | null>(null);

const deleteSummary = computed(() => buildDeleteSummary(deleteTarget.value));

const { hasAccessByCodes } = useAccess();
const canEdit = computed(() => hasAccessByCodes(['Agent:Metric:Edit']));

const [Grid, gridApi] = useVbenVxeGrid<AgentApi.Metric, MetricFilterValues>({
  formOptions: {
    schema: useMetricFilterSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useMetricColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async (_params, formValues: MetricFilterValues) => {
          const list = await getMetricList();
          const filtered = filterMetrics(list, formValues ?? {});
          rows.value = filtered;
          return { items: filtered, total: filtered.length };
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.Metric>,
});

const [MetricFormModal, metricFormModalApi] = useVbenModal({
  connectedComponent: MetricForm,
  destroyOnClose: true,
});

const [DeleteModal, deleteModalApi] = useVbenModal<AgentApi.Metric | null>({
  async onConfirm() {
    const row = deleteTarget.value;
    if (!row) return;
    deleteModalApi.lock();
    try {
      await deleteMetric(row.id);
      message.success('已删除');
      deleteModalApi.close();
      gridApi.query();
    } finally {
      deleteModalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    deleteTarget.value = deleteModalApi.getData() ?? null;
  },
});

function onCreate() {
  metricFormModalApi.setData(null).open();
}

function onEdit(row: AgentApi.Metric) {
  metricFormModalApi.setData(row).open();
}

function onDelete(row: AgentApi.Metric) {
  deleteModalApi.setData(row).open();
}

function onPreview(row: AgentApi.Metric) {
  previewDrawer.value?.show(row);
}

/** 列表内直接启停：成功才落盘，失败回滚原状态并提示错误 */
async function onToggle(row: AgentApi.Metric, next: 0 | 1) {
  if (toggling.value.has(row.id)) return;
  const previous = row.status;
  toggling.value.add(row.id);
  try {
    await updateMetric(row.id, { status: next });
    row.status = next;
    message.success(next === 1 ? '已启用' : '已停用');
  } catch (error) {
    row.status = previous;
    // HTTP 错误由请求拦截器统一弹出可读原因，这里只兜底非 HTTP 异常
    if (!isHandledHttpError(error)) {
      message.error('操作失败，状态未变更');
    }
    gridApi.query();
  } finally {
    toggling.value.delete(row.id);
  }
}

function onExport() {
  exportCsv(
    'agent-metrics',
    metricExportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="指标目录">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Metric:Create'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              新增指标
            </Button>
          </template>
          <template #icons>
            <VxeButton
              circle
              icon="vxe-icon-download"
              title="导出 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #expressionHeader>
        <span class="inline-flex items-center gap-1">
          口径
          <Tooltip :title="EXPRESSION_HELP">
            <IconifyIcon
              class="size-3.5 text-muted-foreground"
              icon="lucide:help-circle"
            />
          </Tooltip>
        </span>
      </template>
      <template #expression="{ row }">
        <span class="break-all font-mono text-xs text-muted-foreground">{{
          row.expression
        }}</span>
      </template>
      <template #dimensionsHeader>
        <span class="inline-flex items-center gap-1">
          维度
          <Tooltip :title="DIMENSIONS_HELP">
            <IconifyIcon
              class="size-3.5 text-muted-foreground"
              icon="lucide:help-circle"
            />
          </Tooltip>
        </span>
      </template>
      <template #dimensions="{ row }">
        <Tag v-for="item in row.dimensions" :key="item" class="mr-1">
          {{ item }}
        </Tag>
      </template>
      <template #status="{ row }">
        <Switch
          v-if="canEdit"
          :checked="row.status === 1"
          :disabled="toggling.has(row.id)"
          :loading="toggling.has(row.id)"
          @change="(checked) => onToggle(row, checked ? 1 : 0)"
        />
        <Tag v-else :color="enabledMeta(row.status).tag">
          {{ enabledMeta(row.status).label }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Metric:Edit'"
          size="small"
          type="link"
          @click="onPreview(row)"
        >
          试算
        </Button>
        <Button
          v-access:code="'Agent:Metric:Edit'"
          size="small"
          type="link"
          @click="onEdit(row)"
        >
          编辑
        </Button>
        <Button
          v-access:code="'Agent:Metric:Delete'"
          danger
          size="small"
          type="link"
          @click="onDelete(row)"
        >
          删除
        </Button>
      </template>
    </Grid>

    <MetricFormModal @success="gridApi.query()" />

    <PreviewDrawer ref="previewDrawer" />

    <DeleteModal :class="MODAL_WIDTH.sm" title="删除指标">
      <div class="space-y-2 text-sm">
        <p>{{ deleteSummary }}</p>
        <p class="text-muted-foreground">
          取数表：{{ deleteTarget?.sourceTable }}；数据范围：{{
            SCOPE_TAG_LABELS[deleteTarget?.scopeTag ?? 'none']
          }}
        </p>
      </div>
    </DeleteModal>
  </Page>
</template>
