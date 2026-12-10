<script lang="ts" setup>
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { Page, useVbenForm, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Alert, Modal as AntModal, Button, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  createDefinition,
  getDefinitionList,
  getModelList,
  getToolList,
  publishDefinition,
  updateDefinition,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { MODAL_WIDTH } from '../shared/layout';
import { DEFINITION_STATUS_META } from '../shared/status';
import VersionHistoryModal from './components/version-history-modal.vue';

/**
 * Agent 定义列表。
 *
 * 后端按 key 保留全部版本：只有 published 参与路由；同一 key 的多个版本
 * 在前端归并成一行，行内标出当前生效版本与草稿数量。
 * 编辑已发布版本不会原地改线上记录，后端会派生一个 version+1 的草稿。
 */
interface DefinitionFormValues {
  description: string;
  fallbackModel?: string;
  key: string;
  maxSteps: number;
  model: string;
  name: string;
  permissionScope?: string;
  routingKeywords?: string;
  systemPrompt: string;
  timeoutMs: number;
  tokenBudget: number;
  tools?: string[];
}

interface SelectOption {
  disabled?: boolean;
  label: string;
  value: string;
}

/** 按 key 归并后的一行：versions 为该 key 的全部版本，供版本历史使用 */
interface DefinitionGroup {
  key: string;
  name: string;
  model: string;
  fallbackModel: null | string;
  updateTime: string;
  published: AgentApi.Definition | null;
  drafts: AgentApi.Definition[];
  draftCount: number;
  editTarget: AgentApi.Definition;
  publishTarget: AgentApi.Definition | null;
  versions: AgentApi.Definition[];
}

const groups = ref<DefinitionGroup[]>([]);
const editing = ref<AgentApi.Definition | null>(null);
const modelOptions = ref<SelectOption[]>([]);
const toolOptions = ref<SelectOption[]>([]);

const modalTitle = computed(() => {
  if (!editing.value) return '新增 Agent';
  if (editing.value.status === 'published') {
    return `编辑线上 v${editing.value.version}`;
  }
  return `编辑草稿 v${editing.value.version}`;
});

const columns = [
  { field: 'key', minWidth: 120, title: 'Key' },
  { field: 'name', minWidth: 120, title: '名称' },
  {
    field: 'published',
    slots: { default: 'published' },
    title: '生效版本',
    width: 110,
  },
  {
    field: 'draftCount',
    slots: { default: 'draftCount' },
    title: '草稿',
    width: 100,
  },
  { field: 'model', minWidth: 140, title: '主模型' },
  { field: 'fallbackModel', minWidth: 140, title: '兜底模型' },
  { field: 'updateTime', minWidth: 160, title: '更新时间' },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 170,
  },
];

const exportColumns = [
  { key: 'key', title: 'Key' },
  { key: 'name', title: '名称' },
  { key: 'currentVersion', title: '生效版本' },
  { key: 'draftCountText', title: '草稿数' },
  { key: 'model', title: '主模型' },
  { key: 'fallbackModel', title: '兜底模型' },
  { key: 'updateTime', title: '更新时间' },
];

const formOptions: VbenFormProps = {
  schema: [
    {
      component: 'Input',
      componentProps: {
        allowClear: true,
        placeholder: '按 Key 或名称筛选',
      },
      fieldName: 'keyword',
      label: '关键词',
    },
  ],
  submitOnChange: true,
};

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions,
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async (_params, formValues) => {
          const list = await getDefinitionList();
          const keyword = String(formValues?.keyword ?? '')
            .trim()
            .toLowerCase();
          const grouped = groupByKey(list).filter(
            (group) =>
              !keyword ||
              group.key.toLowerCase().includes(keyword) ||
              group.name.toLowerCase().includes(keyword),
          );
          groups.value = grouped;
          return { items: grouped, total: grouped.length };
        },
      },
    },
    rowConfig: { keyField: 'key' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<DefinitionGroup>,
});

const schema = [
  {
    component: 'Input',
    componentProps: {
      placeholder: '小写字母开头，例如 hr',
    },
    fieldName: 'key',
    help: '发布后不可修改；运行时与 trace 都用它',
    label: 'Key',
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'name',
    label: '名称',
    rules: 'required',
  },
  {
    component: 'Select',
    componentProps: {
      optionFilterProp: 'label',
      options: [],
      placeholder: '从模型管理选择',
      showSearch: true,
    },
    fieldName: 'model',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '主模型',
    rules: 'selectRequired',
  },
  {
    component: 'Select',
    componentProps: {
      allowClear: true,
      optionFilterProp: 'label',
      options: [],
      placeholder: '可留空',
      showSearch: true,
    },
    fieldName: 'fallbackModel',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '兜底模型',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: 'all / role:admin,role:ops / dept:xxx',
    },
    fieldName: 'permissionScope',
    help: '决定哪些角色或部门能在工作台路由到它',
    label: '可见范围',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { class: 'w-full', max: 10, min: 1 },
    fieldName: 'maxSteps',
    label: '步数上限',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { class: 'w-full', max: 120_000, min: 1000, step: 1000 },
    fieldName: 'timeoutMs',
    label: '超时（毫秒）',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    componentProps: { class: 'w-full', max: 16_000, min: 2000, step: 1000 },
    fieldName: 'tokenBudget',
    label: '上下文预算（token）',
    rules: 'required',
  },
  {
    component: 'Input',
    componentProps: {
      placeholder: '逗号分隔，例如 请假,考勤,年假',
    },
    fieldName: 'routingKeywords',
    label: '路由关键词',
  },
  {
    component: 'Select',
    componentProps: {
      maxTagCount: 3,
      mode: 'multiple',
      optionFilterProp: 'label',
      options: [],
      placeholder: '从工具注册表选择',
      showSearch: true,
    },
    fieldName: 'tools',
    formItemClass: 'col-span-2 md:col-span-2',
    help: '只展示已注册工具；停用工具仍会显示，避免历史配置丢项',
    label: '工具白名单',
  },
  {
    component: 'Textarea',
    componentProps: { rows: 4 },
    fieldName: 'description',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '路由描述',
    help: '给路由模型看：什么问题应该找它',
    rules: 'required',
  },
  {
    component: 'Textarea',
    componentProps: { rows: 8 },
    fieldName: 'systemPrompt',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '系统提示词',
    rules: 'required',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2 md:col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2 gap-x-4',
});

const [Modal, modalApi] = useVbenModal<AgentApi.Definition | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const base = editing.value;
    const values = (await formApi.getValues()) as DefinitionFormValues;
    const payload = buildPayload(values);

    const persist = async () => {
      modalApi.lock();
      try {
        const saved = base
          ? await updateDefinition(base.id, payload)
          : await createDefinition({ ...payload, key: values.key.trim() });
        if (base?.status === 'published') {
          message.success(
            `已派生 v${saved.version} 草稿，线上 v${base.version} 保持不变`,
          );
        } else {
          message.success(base ? '草稿已保存' : '已新增草稿');
        }
        modalApi.close();
        gridApi.query();
      } catch (error) {
        // HTTP 错误已由请求拦截器弹出后端可读原因；这里只兜底非 HTTP 异常
        if (!isHandledHttpError(error)) {
          message.error(readErrorMessage(error));
        }
      } finally {
        modalApi.lock(false);
      }
    };

    // 编辑线上版本：提交前明确告知会派生新草稿，不影响当前生效配置
    if (base && base.status === 'published') {
      AntModal.confirm({
        title: '派生新草稿版本',
        content: `基于线上 v${base.version} 将派生 v${base.version + 1} 草稿；线上版本保持不变，草稿发布前不会生效。`,
        okText: '继续保存',
        onOk: async () => {
          await persist();
        },
      });
    } else {
      await persist();
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    editing.value = data ?? null;

    const [models, tools] = await Promise.all([getModelList(), getToolList()]);
    modelOptions.value = models
      .filter((item) => !item.capabilities?.embedding)
      .map((item) => ({
        disabled: item.status !== 1,
        label: `${item.modelId}${item.status === 1 ? '' : ' · 停用'}`,
        value: item.key,
      }));
    toolOptions.value = tools.map((item) => ({
      disabled: !item.enabled,
      label: `${item.name}（${item.key}）${item.enabled ? '' : ' · 停用'}`,
      value: item.key,
    }));
    formApi.updateSchema([
      {
        componentProps: {
          disabled: Boolean(data),
        },
        fieldName: 'key',
      },
      {
        componentProps: {
          options: modelOptions.value,
        },
        fieldName: 'model',
      },
      {
        componentProps: {
          options: modelOptions.value,
        },
        fieldName: 'fallbackModel',
      },
      {
        componentProps: {
          options: toolOptions.value,
        },
        fieldName: 'tools',
      },
    ]);

    if (data) {
      formApi.setValues({
        description: data.description,
        fallbackModel: data.fallbackModel ?? undefined,
        key: data.key,
        maxSteps: data.maxSteps,
        model: data.model,
        name: data.name,
        permissionScope: data.permissionScope,
        routingKeywords: data.routingKeywords.join(','),
        systemPrompt: data.systemPrompt,
        timeoutMs: data.timeoutMs,
        tokenBudget: data.tokenBudget,
        tools: data.tools,
      });
    } else {
      formApi.reset();
      formApi.setValues({
        description: '',
        fallbackModel: undefined,
        key: '',
        maxSteps: 5,
        model: '',
        name: '',
        permissionScope: 'all',
        routingKeywords: '',
        systemPrompt: '',
        timeoutMs: 90_000,
        tokenBudget: 8000,
        tools: [],
      });
    }
  },
});

const [HistoryModal, historyModalApi] = useVbenModal({
  connectedComponent: VersionHistoryModal,
  destroyOnClose: true,
});

function groupByKey(list: AgentApi.Definition[]): DefinitionGroup[] {
  const byKey = new Map<string, AgentApi.Definition[]>();
  for (const item of list) {
    const bucket = byKey.get(item.key) ?? [];
    bucket.push(item);
    byKey.set(item.key, bucket);
  }
  const grouped: DefinitionGroup[] = [];
  for (const [key, versions] of byKey) {
    const sorted = versions.toSorted((a, b) => b.version - a.version);
    const drafts = sorted.filter((v) => v.status === 'draft');
    const published = sorted.find((v) => v.status === 'published') ?? null;
    const display = drafts[0] ?? published;
    if (!display) continue;
    grouped.push({
      key,
      name: display.name,
      model: display.model,
      fallbackModel: display.fallbackModel,
      updateTime: display.updateTime,
      published,
      drafts,
      draftCount: drafts.length,
      editTarget: display,
      publishTarget: drafts[0] ?? null,
      versions: sorted,
    });
  }
  return grouped.toSorted((a, b) => a.key.localeCompare(b.key));
}

function buildPayload(values: DefinitionFormValues) {
  return {
    description: values.description.trim(),
    fallbackModel: values.fallbackModel || null,
    maxSteps: values.maxSteps,
    model: values.model,
    name: values.name.trim(),
    permissionScope: values.permissionScope?.trim() || 'all',
    routingKeywords: splitList(values.routingKeywords ?? ''),
    systemPrompt: values.systemPrompt,
    timeoutMs: values.timeoutMs,
    tokenBudget: values.tokenBudget,
    tools: values.tools ?? [],
  };
}

function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
}

function onCreate() {
  editing.value = null;
  modalApi.setData(null).open();
}

function onEdit(group: DefinitionGroup) {
  editing.value = group.editTarget;
  modalApi.setData(group.editTarget).open();
}

function onPublish(group: DefinitionGroup) {
  const target = group.publishTarget;
  if (!target) return;
  AntModal.confirm({
    title: '发布版本',
    content: `发布 v${target.version} 后，它将成为「${group.name}」的线上生效版本，同 key 其他版本转为草稿；golden set 未通过将拒绝本次发布。`,
    okText: '发布',
    onOk: async () => {
      try {
        const saved = await publishDefinition(target.id);
        message.success(`已发布 v${saved.version}，工作台已将其加入路由候选`);
        gridApi.query();
      } catch (error) {
        // HTTP 错误的后端可读原因由请求拦截器统一弹出；这里只兜底非 HTTP 异常
        if (!isHandledHttpError(error)) {
          message.error(readErrorMessage(error));
        }
      }
    },
  });
}

function onHistory(group: DefinitionGroup) {
  historyModalApi.setData({ key: group.key, versions: group.versions }).open();
}

function splitList(text: string) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function onExport() {
  exportCsv(
    'agent-definitions',
    exportColumns,
    groups.value.map((group) => ({
      key: group.key,
      name: group.name,
      currentVersion: group.published
        ? `v${group.published.version}`
        : '未发布',
      draftCountText: group.draftCount > 0 ? `草稿 ${group.draftCount}` : '—',
      model: group.model,
      fallbackModel: group.fallbackModel ?? '—',
      updateTime: group.updateTime,
    })),
  );
}
</script>

<template>
  <Page auto-content-height>
    <Grid table-title="Agent 定义">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Definition:Edit'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              新增 Agent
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

      <template #published="{ row }">
        <Tag v-if="row.published" :color="DEFINITION_STATUS_META.published.tag">
          v{{ row.published.version }}
        </Tag>
        <span v-else class="text-xs text-muted-foreground">未发布</span>
      </template>
      <template #draftCount="{ row }">
        <Tag
          v-if="row.draftCount > 0"
          :color="DEFINITION_STATUS_META.draft.tag"
        >
          草稿 {{ row.draftCount }}
        </Tag>
        <span v-else class="text-xs text-muted-foreground">—</span>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Definition:Edit'"
          size="small"
          type="link"
          @click="onEdit(row)"
        >
          编辑
        </Button>
        <Button
          v-if="row.publishTarget"
          v-access:code="'Agent:Definition:Publish'"
          size="small"
          type="link"
          @click="onPublish(row)"
        >
          发布
        </Button>
        <Button size="small" type="link" @click="onHistory(row)">历史</Button>
      </template>
    </Grid>

    <Modal :class="MODAL_WIDTH.lg" :title="modalTitle">
      <Alert
        v-if="editing?.status === 'published'"
        class="mb-3"
        show-icon
        type="info"
      >
        保存后将基于线上 v{{ editing.version }} 派生 v{{ editing.version + 1 }}
        草稿，线上版本不受影响。
      </Alert>
      <Form class="mx-4" />
    </Modal>

    <HistoryModal />
  </Page>
</template>
