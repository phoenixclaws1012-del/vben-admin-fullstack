<script lang="ts" setup>
import type { MetricFilterValues } from './model';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Switch, TabPane, Tabs, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteMetric,
  exportMetricYaml,
  getMetricList,
  getMetricUsage,
  updateMetric,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { MODAL_WIDTH } from '../shared/layout';
import { enabledMeta } from '../shared/status';
import {
  metricExportColumns,
  SCOPE_FIXED_HELP,
  useMetricColumns,
  useMetricFilterSchema,
} from './data';
import {
  buildDeleteSummary,
  filterMetrics,
  metricBusinessLabel,
} from './model';
import MetricDetailDrawer from './modules/metric-detail-drawer.vue';
import MetricForm from './modules/metric-form.vue';
import MetricTablePanel from './modules/metric-table-panel.vue';
import MetricUsagePanel from './modules/metric-usage-panel.vue';
import MetricWizard from './modules/metric-wizard.vue';
import MetricYamlImport from './modules/metric-yaml-import.vue';
import PreviewDrawer from './modules/preview-drawer.vue';

/**
 * 数据接入。
 *
 * 「指标口径」是统计 Agent 的唯一取数契约；「数据表」只读展示已登记表，
 * 新增表仍需开发在 data-scope-policy.ts 登记并评审。
 */
type ActiveTab = 'metrics' | 'tables' | 'usage';

const activeTab = ref<ActiveTab>('metrics');

const rows = ref<AgentApi.Metric[]>([]);
const usageByKey = ref<Map<string, number>>(new Map());
const deleteTarget = ref<AgentApi.Metric | null>(null);
/** 正在切换启停的指标 id，防止连点 */
const toggling = ref<Set<string>>(new Set());
const previewDrawer = ref<InstanceType<typeof PreviewDrawer> | null>(null);
const detailDrawer = ref<InstanceType<typeof MetricDetailDrawer> | null>(null);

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
          const [list, usage] = await Promise.all([
            getMetricList(),
            getMetricUsage().catch(() => null),
          ]);
          usageByKey.value = new Map(
            (usage?.items ?? []).map((item) => [item.key, item.count]),
          );
          const filtered = filterMetrics(list, formValues ?? {});
          rows.value = filtered;
          return { items: filtered, total: filtered.length };
        },
      },
    },
    rowConfig: { height: 64, keyField: 'id' },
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

const [WizardModal, wizardModalApi] = useVbenModal({
  connectedComponent: MetricWizard,
  destroyOnClose: true,
});

const [YamlImportModal, yamlImportModalApi] = useVbenModal({
  connectedComponent: MetricYamlImport,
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
    } catch (error) {
      // 被评测引用时后端返回 409，保留弹窗让用户先处理引用
      if (!isHandledHttpError(error)) {
        message.error('删除失败，请先检查评测引用');
      }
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
  wizardModalApi.open();
}

function onImportYaml() {
  yamlImportModalApi.open();
}

async function onExportYaml() {
  try {
    const file = await exportMetricYaml();
    const url = URL.createObjectURL(
      new Blob([file.content], { type: 'application/yaml;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = file.filename;
    link.click();
    URL.revokeObjectURL(url);
    message.success(`已导出 ${file.count} 条指标`);
  } catch (error) {
    if (!isHandledHttpError(error)) message.error('导出 YAML 失败');
  }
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

function onDetail(row: AgentApi.Metric) {
  detailDrawer.value?.open(row, usageByKey.value.get(row.key) ?? 0);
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
    <div
      class="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border/60 bg-card"
    >
      <div class="shrink-0 border-b border-border/60 px-4 pt-3">
        <Tabs
          v-model:active-key="activeTab"
          class="data-access-tabs"
          size="medium"
        >
          <TabPane key="metrics" tab="指标口径" />
          <TabPane key="tables" tab="数据表" />
          <TabPane key="usage" tab="调用看板" />
        </Tabs>
      </div>

      <div class="min-h-0 flex-1 p-3">
        <div
          v-if="activeTab === 'metrics'"
          class="h-full min-h-0 overflow-hidden"
        >
          <Grid table-title="指标列表">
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
                    icon="vxe-icon-upload"
                    title="导入 YAML"
                    @click="onImportYaml"
                  />
                  <VxeButton
                    circle
                    icon="vxe-icon-download"
                    title="导出 YAML"
                    @click="onExportYaml"
                  />
                  <VxeButton
                    circle
                    icon="vxe-icon-download"
                    title="导出 CSV"
                    @click="onExport"
                  />
                </template>
              </TableToolbar>
            </template>
            <template #name="{ row }">
              <div class="min-w-0">
                <div class="truncate font-medium">{{ row.name }}</div>
                <div
                  v-if="row.synonyms?.length"
                  class="truncate text-xs text-muted-foreground"
                >
                  别名：{{ row.synonyms.join('、') }}
                </div>
              </div>
            </template>
            <template #summary="{ row }">
              <span class="line-clamp-2 text-xs text-muted-foreground">
                {{ metricBusinessLabel(row) }}
              </span>
            </template>
            <template #dimensions="{ row }">
              <Tag v-for="item in row.dimensions" :key="item" class="mr-1">
                {{ item }}
              </Tag>
            </template>
            <template #usage="{ row }">
              <span class="text-sm">{{ usageByKey.get(row.key) ?? 0 }}</span>
            </template>
            <template #evalCases="{ row }">
              <Tag v-if="(row.evalCaseCount ?? 0) > 0" color="blue">
                {{ row.evalCaseCount }}
              </Tag>
              <span v-else class="text-xs text-muted-foreground">0</span>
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
              <Button size="small" type="link" @click="onDetail(row)">
                详情
              </Button>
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
        </div>

        <div v-else class="h-full overflow-y-auto">
          <MetricTablePanel v-if="activeTab === 'tables'" />
          <MetricUsagePanel v-else />
        </div>
      </div>
    </div>

    <MetricFormModal @success="gridApi.query()" />
    <WizardModal @success="gridApi.query()" />
    <YamlImportModal @success="gridApi.query()" />
    <MetricDetailDrawer
      ref="detailDrawer"
      @generated="gridApi.query()"
      @updated="gridApi.query()"
    />
    <PreviewDrawer ref="previewDrawer" />

    <DeleteModal :class="MODAL_WIDTH.sm" title="删除指标">
      <div class="space-y-2 text-sm">
        <p>{{ deleteSummary }}</p>
        <p class="text-muted-foreground">
          取数表：{{ deleteTarget?.sourceTable }}。{{ SCOPE_FIXED_HELP }}
        </p>
        <p
          v-if="(deleteTarget?.evalCaseCount ?? 0) > 0"
          class="text-destructive"
        >
          该指标已被
          {{ deleteTarget?.evalCaseCount }} 条评测用例引用，后端会拒绝删除；
          请先停用指标或调整用例。
        </p>
      </div>
    </DeleteModal>
  </Page>
</template>

<style scoped>
.data-access-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}
</style>
