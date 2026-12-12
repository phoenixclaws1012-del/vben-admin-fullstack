<script lang="ts" setup>
import type { ToolFilterValues } from './model';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page, useVbenModal } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';

import { Button, Modal, Switch, Tag, Tooltip } from 'antdv-next';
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
  riskMeta,
  trialDisabledReason,
  usageSummary,
} from './model';
import ReferenceDrawer from './modules/reference-drawer.vue';
import ToolDetailDrawer from './modules/tool-detail-drawer.vue';
import ToolForm from './modules/tool-form.vue';
import ToolRevisionDrawer from './modules/tool-revision-drawer.vue';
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
const revisionDrawer = ref<InstanceType<typeof ToolRevisionDrawer> | null>(
  null,
);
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

function onRevision(row: AgentApi.Tool) {
  revisionDrawer.value?.show(row);
}

function onTrial(row: AgentApi.Tool) {
  trialDrawer.value?.show(row);
}

/** 列表内直接启停：成功才落盘，失败回滚原状态并提示错误 */
async function onToggle(row: AgentApi.Tool, next: boolean) {
  if (toggling.value.has(row.id)) return;
  if (!next && row.publishedReferenceCount > 0) {
    const confirmed = await confirmDisableReferenced(row);
    if (!confirmed) return;
  }
  const previous = row.enabled;
  toggling.value.add(row.id);
  try {
    await updateTool(row.id, {
      enabled: next,
      ...(next ? {} : { force: row.publishedReferenceCount > 0 }),
    });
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

/** 停用线上正在使用的工具前确认，明确影响面 */
function confirmDisableReferenced(row: AgentApi.Tool): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      content: `已发布 Agent 中有 ${row.publishedReferenceCount} 个正在使用该工具，停用后这些 Agent 运行时会缺少该工具，相关对话可能直接失败。`,
      okButtonProps: { danger: true },
      okText: '确认停用',
      onCancel: () => resolve(false),
      onOk: () => resolve(true),
      title: '停用会影响已发布 Agent',
    });
  });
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
      <template #references="{ row }">
        <span
          v-if="row.referenceCount === 0"
          class="text-xs text-muted-foreground"
        >
          无引用
        </span>
        <span v-else class="text-xs">
          {{ row.referenceCount }} 个
          <span v-if="row.publishedReferenceCount > 0" class="text-destructive">
            （已发布 {{ row.publishedReferenceCount }}）
          </span>
        </span>
      </template>
      <template #riskLevel="{ row }">
        <Tag :color="riskMeta(row.riskLevel).color">
          {{ riskMeta(row.riskLevel).label }}
        </Tag>
        <Tag v-if="row.deprecated" class="ml-1" color="default">已弃用</Tag>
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
        <Button
          v-access:code="'Agent:Tool:List'"
          size="small"
          type="link"
          @click="onRevision(row)"
        >
          版本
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
    <ToolRevisionDrawer ref="revisionDrawer" @success="gridApi.query()" />
    <TrialDrawer ref="trialDrawer" />
  </Page>
</template>
