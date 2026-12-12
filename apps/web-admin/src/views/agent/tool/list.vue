<script lang="ts" setup>
import type { ToolFilterValues } from './model';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page, useVbenModal } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';

import { Button, Switch, Tag, Tooltip } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getToolList, getToolUsage, updateTool } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { enabledMeta } from '../shared/status';
import {
  toolExportColumns,
  USAGE_HELP,
  useToolColumns,
  useToolFilterSchema,
} from './data';
import {
  filterTools,
  indexToolUsage,
  kindLabel,
  trialDisabledReason,
  usageSummary,
} from './model';
import ReferenceDrawer from './modules/reference-drawer.vue';
import ToolDetailDrawer from './modules/tool-detail-drawer.vue';
import ToolForm from './modules/tool-form.vue';
import TrialDrawer from './modules/trial-drawer.vue';

/**
 * 工具注册表。
 *
 * 只允许改说明与启用状态；工具行为在代码里，配置页改不了。
 * inputSchema / outputSchema / permissionCode 为只读契约，详情抽屉里查看。
 */
const rows = ref<AgentApi.Tool[]>([]);
/** 运行概况按 key 索引；概况接口失败不影响列表本身 */
const usageByKey = ref<Map<string, AgentApi.ToolUsage>>(new Map());
/** 正在切换启停的工具 id，防止连点 */
const toggling = ref<Set<string>>(new Set());
const referenceDrawer = ref<InstanceType<typeof ReferenceDrawer> | null>(null);
const trialDrawer = ref<InstanceType<typeof TrialDrawer> | null>(null);

const { hasAccessByCodes } = useAccess();
const canEdit = computed(() => hasAccessByCodes(['Agent:Tool:Edit']));

const [Grid, gridApi] = useVbenVxeGrid<AgentApi.Tool, ToolFilterValues>({
  formOptions: {
    schema: useToolFilterSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useToolColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async (_params, formValues: ToolFilterValues) => {
          const [list, usage] = await Promise.all([
            getToolList(),
            getToolUsage().catch(() => null),
          ]);
          const filtered = filterTools(list, formValues ?? {});
          rows.value = filtered;
          usageByKey.value = indexToolUsage(usage?.items ?? []);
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
  } as VxeTableGridOptions<AgentApi.Tool>,
});

const [ToolFormModal, toolFormModalApi] = useVbenModal({
  connectedComponent: ToolForm,
  destroyOnClose: true,
});

const detailDrawer = ref<InstanceType<typeof ToolDetailDrawer> | null>(null);

function onEdit(row: AgentApi.Tool) {
  toolFormModalApi.setData(row).open();
}

function onDetail(row: AgentApi.Tool) {
  detailDrawer.value?.open(row);
}

function onReference(row: AgentApi.Tool) {
  referenceDrawer.value?.show(row);
}

function onTrial(row: AgentApi.Tool) {
  trialDrawer.value?.show(row);
}

/** 列表内直接启停：成功才落盘，失败回滚原状态并提示错误 */
async function onToggle(row: AgentApi.Tool, next: boolean) {
  if (toggling.value.has(row.id)) return;
  const previous = row.enabled;
  toggling.value.add(row.id);
  try {
    await updateTool(row.id, { enabled: next });
    row.enabled = next;
    message.success(next ? '已启用' : '已停用');
  } catch (error) {
    row.enabled = previous;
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
    'agent-tools',
    toolExportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="工具注册表">
      <template #toolbar-tools>
        <TableToolbar>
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
      <template #kind="{ row }">
        <Tag>{{ kindLabel(row.kind) }}</Tag>
      </template>
      <template #usageHeader>
        <span class="inline-flex items-center gap-1">
          近 7 天
          <Tooltip :title="USAGE_HELP">
            <IconifyIcon
              class="size-3.5 text-muted-foreground"
              icon="lucide:help-circle"
            />
          </Tooltip>
        </span>
      </template>
      <template #usageSummary="{ row }">
        <span
          class="text-xs"
          :class="
            usageByKey.get(row.key)?.failed
              ? 'text-destructive'
              : 'text-muted-foreground'
          "
        >
          {{ usageSummary(usageByKey.get(row.key)) }}
        </span>
      </template>
      <template #permissionCode="{ row }">
        <Tag v-if="row.permissionCode">{{ row.permissionCode }}</Tag>
        <span v-else class="text-xs text-muted-foreground">无额外权限</span>
      </template>
      <template #enabled="{ row }">
        <Switch
          v-if="canEdit"
          :checked="row.enabled"
          :disabled="toggling.has(row.id)"
          :loading="toggling.has(row.id)"
          @change="(checked) => onToggle(row, Boolean(checked))"
        />
        <Tag v-else :color="enabledMeta(row.enabled).tag">
          {{ enabledMeta(row.enabled).label }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Tool:Edit'"
          size="small"
          type="link"
          @click="onEdit(row)"
        >
          编辑
        </Button>
        <Button size="small" type="link" @click="onDetail(row)">详情</Button>
        <Button
          v-access:code="'Agent:Tool:List'"
          size="small"
          type="link"
          @click="onReference(row)"
        >
          引用
        </Button>
        <Button
          v-access:code="'Agent:Tool:List'"
          :disabled="row.kind !== 'read'"
          size="small"
          :title="trialDisabledReason(row)"
          type="link"
          @click="onTrial(row)"
        >
          试运行
        </Button>
      </template>
    </Grid>

    <ToolFormModal @success="gridApi.query()" />

    <ToolDetailDrawer ref="detailDrawer" />

    <ReferenceDrawer ref="referenceDrawer" />
    <TrialDrawer ref="trialDrawer" />
  </Page>
</template>
