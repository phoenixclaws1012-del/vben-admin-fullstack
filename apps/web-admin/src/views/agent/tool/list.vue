<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import {
  Page,
  useVbenDrawer,
  useVbenForm,
  useVbenModal,
} from '@vben/common-ui';

import { Button, Switch, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getToolList, updateTool } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { DRAWER_WIDTH, MODAL_WIDTH } from '../shared/layout';
import { ENABLED_META } from '../shared/status';
import ReferenceDrawer from './components/reference-drawer.vue';
import SchemaPanel from './components/schema-panel.vue';
import TrialDrawer from './components/trial-drawer.vue';

/**
 * 工具注册表。
 *
 * 只允许改说明与启用状态；工具行为在代码里，配置页改不了。
 * inputSchema / outputSchema / permissionCode 为只读契约，详情抽屉里查看。
 */
interface ToolFormValues {
  description: string;
  enabled: boolean;
}

/** 列表前端筛选条件（接口返回全量数组，筛选在页面内完成） */
interface ToolFilterValues {
  enabled?: '' | boolean;
  keyword?: string;
  kind?: '' | AgentApi.Tool['kind'];
}

const { hasAccessByCodes } = useAccess();
const canEdit = computed(() => hasAccessByCodes(['Agent:Tool:Edit']));

/** 启用 / 停用的文案与颜色统一走 shared/status.ts */
function enabledMeta(enabled: boolean) {
  return ENABLED_META[enabled ? 'enabled' : 'disabled'];
}

const rows = ref<AgentApi.Tool[]>([]);
const editing = ref<AgentApi.Tool | null>(null);
const detail = ref<AgentApi.Tool | null>(null);
/** 正在切换启停的工具 id，防止连点 */
const toggling = ref<Set<string>>(new Set());
const referenceDrawer = ref<InstanceType<typeof ReferenceDrawer> | null>(null);
const trialDrawer = ref<InstanceType<typeof TrialDrawer> | null>(null);

const kindOptions = [
  { label: '只读', value: 'read' },
  { label: '写入', value: 'write' },
  { label: '交互', value: 'interactive' },
];

const enabledOptions = [
  { label: '启用', value: true },
  { label: '停用', value: false },
];

const filterSchema: VbenFormSchema[] = [
  {
    component: 'Input',
    componentProps: { allowClear: true, placeholder: '按 Key / 名称搜索' },
    fieldName: 'keyword',
    label: '关键字',
  },
  {
    component: 'Select',
    componentProps: { allowClear: true, options: kindOptions },
    fieldName: 'kind',
    label: '类型',
  },
  {
    component: 'Select',
    componentProps: { allowClear: true, options: enabledOptions },
    fieldName: 'enabled',
    label: '状态',
  },
];

const columns = [
  { field: 'key', minWidth: 150, title: 'Key' },
  { field: 'name', minWidth: 120, title: '名称' },
  { field: 'kind', slots: { default: 'kind' }, title: '类型', width: 90 },
  { field: 'description', minWidth: 280, title: '说明' },
  {
    field: 'permissionCode',
    slots: { default: 'permissionCode' },
    title: '权限码',
    width: 150,
  },
  { field: 'enabled', slots: { default: 'enabled' }, title: '启用', width: 90 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 210,
  },
];

const exportColumns = columns.flatMap((item) =>
  item.field ? [{ key: item.field, title: item.title }] : [],
);

function filterTools(list: AgentApi.Tool[], values: ToolFilterValues) {
  const keyword = (values.keyword ?? '').trim().toLowerCase();
  return list.filter((item) => {
    if (
      keyword &&
      !(
        item.key.toLowerCase().includes(keyword) ||
        item.name.toLowerCase().includes(keyword)
      )
    ) {
      return false;
    }
    if (values.kind && item.kind !== values.kind) return false;
    if (
      values.enabled !== undefined &&
      values.enabled !== '' &&
      item.enabled !== values.enabled
    ) {
      return false;
    }
    return true;
  });
}

const [Grid, gridApi] = useVbenVxeGrid<AgentApi.Tool, ToolFilterValues>({
  formOptions: {
    schema: filterSchema,
    submitOnChange: true,
  },
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async (_params, formValues: ToolFilterValues) => {
          const list = await getToolList();
          const filtered = filterTools(list, formValues ?? {});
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
  } as VxeTableGridOptions<AgentApi.Tool>,
});

const schema = [
  {
    component: 'Textarea',
    componentProps: { rows: 5 },
    fieldName: 'description',
    help: '写清什么时候用、什么时候不要用',
    label: '工具说明',
    rules: 'required',
  },
  {
    component: 'Switch',
    fieldName: 'enabled',
    label: '启用',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Tool>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const data = modalApi.getData();
    if (!data) return;
    const values = (await formApi.getValues()) as ToolFormValues;
    modalApi.lock();
    try {
      await updateTool(data.id, {
        description: values.description.trim(),
        enabled: values.enabled,
      });
      message.success('已保存');
      modalApi.close();
      gridApi.query();
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    if (!data) return;
    editing.value = data;
    formApi.setValues({
      description: data.description,
      enabled: data.enabled,
    });
  },
});

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Tool>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    detail.value = drawerApi.getData() ?? null;
  },
});

function onEdit(row: AgentApi.Tool) {
  modalApi.setData(row).open();
}

function onDetail(row: AgentApi.Tool) {
  drawerApi.setData(row).open();
}

/** 非只读工具的试运行入口禁用原因，与后端拒绝文案对齐 */
function trialDisabledReason(row: AgentApi.Tool): string {
  if (row.kind === 'write') return '写入工具可能产生写操作，不支持试运行';
  if (row.kind === 'interactive')
    return '交互工具需要等待用户交互，不支持试运行';
  return '';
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
    exportColumns,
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
        <Tag>
          {{
            row.kind === 'read'
              ? '只读'
              : row.kind === 'write'
                ? '写入'
                : '交互'
          }}
        </Tag>
      </template>
      <template #permissionCode="{ row }">
        <Tag v-if="row.permissionCode">{{ row.permissionCode }}</Tag>
        <span v-else class="text-xs text-muted-foreground">无额外权限</span>
      </template>
      <template #enabled="{ row }">
        <Switch
          v-if="canEdit"
          :checked="row.enabled"
          :loading="toggling.has(row.id)"
          :disabled="toggling.has(row.id)"
          @change="(checked) => onToggle(row, Boolean(checked))"
        />
        <Tag v-else :color="enabledMeta(row.enabled).tag">
          {{ enabledMeta(row.enabled).label }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          size="small"
          type="link"
          v-access:code="'Agent:Tool:Edit'"
          @click="onEdit(row)"
        >
          编辑
        </Button>
        <Button size="small" type="link" @click="onDetail(row)">详情</Button>
        <Button
          size="small"
          type="link"
          v-access:code="'Agent:Tool:List'"
          @click="onReference(row)"
        >
          引用
        </Button>
        <Button
          size="small"
          :disabled="row.kind !== 'read'"
          :title="trialDisabledReason(row)"
          type="link"
          v-access:code="'Agent:Tool:List'"
          @click="onTrial(row)"
        >
          试运行
        </Button>
      </template>
    </Grid>

    <Modal :class="MODAL_WIDTH.md" :title="editing ? '编辑工具' : '工具详情'">
      <Form class="mx-4" />
    </Modal>

    <Drawer :footer="false" :class="DRAWER_WIDTH.md" title="工具详情">
      <div class="space-y-3 p-4">
        <div class="grid grid-cols-2 gap-3 text-sm">
          <div class="min-w-0 break-all">
            <span class="text-muted-foreground">Key：</span>
            {{ detail?.key }}
          </div>
          <div class="min-w-0 break-all">
            <span class="text-muted-foreground">名称：</span>
            {{ detail?.name }}
          </div>
          <div class="min-w-0 break-all">
            <span class="text-muted-foreground">类型：</span>
            {{
              detail?.kind === 'read'
                ? '只读'
                : detail?.kind === 'write'
                  ? '写入'
                  : '交互'
            }}
          </div>
          <div class="min-w-0 break-all">
            <span class="text-muted-foreground">权限码：</span>
            <Tag v-if="detail?.permissionCode">
              {{ detail.permissionCode }}
            </Tag>
            <span v-else class="text-muted-foreground">无额外权限</span>
          </div>
        </div>
        <p class="min-w-0 break-all text-sm leading-6">
          {{ detail?.description || '—' }}
        </p>
        <SchemaPanel title="入参 Schema" :schema="detail?.inputSchema" />
        <SchemaPanel title="出参 Schema" :schema="detail?.outputSchema" />
      </div>
    </Drawer>

    <ReferenceDrawer ref="referenceDrawer" />
    <TrialDrawer ref="trialDrawer" />
  </Page>
</template>
