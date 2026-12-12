<script lang="ts" setup>
import type { DefinitionGroup } from './model';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Modal as AntModal, Button, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid, VbenTableAction } from '#/adapter/vxe-table';
import {
  deleteDefinition,
  deleteDefinitionVersions,
  getDefinitionList,
  publishDefinition,
  unpublishDefinition,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { DEFINITION_STATUS_META, definitionStatusMeta } from '../shared/status';
import {
  definitionExportColumns,
  useDefinitionColumns,
  useDefinitionSearchFormOptions,
} from './data';
import {
  buildExportRows,
  filterGroups,
  groupByKey,
  readErrorMessage,
} from './model';
import DefinitionForm from './modules/definition-form.vue';
import EvalDrawer from './modules/eval-drawer.vue';
import VersionHistoryModal from './modules/version-history-modal.vue';

/**
 * Agent 定义列表。
 *
 * 后端按 key 保留全部版本：只有 published 参与路由；同一 key 的多个版本
 * 在前端归并成一行，行内标出当前生效版本与草稿数量。
 * 编辑已发布版本不会原地改线上记录，后端会派生一个 version+1 的草稿。
 */
const groups = ref<DefinitionGroup[]>([]);

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: useDefinitionSearchFormOptions(),
  gridOptions: {
    columns: useDefinitionColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async (_params, formValues) => {
          const list = await getDefinitionList();
          const filtered = filterGroups(
            groupByKey(list),
            String(formValues?.keyword ?? ''),
          );
          groups.value = filtered;
          return { items: filtered, total: filtered.length };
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

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: DefinitionForm,
  destroyOnClose: true,
});

const [HistoryModal, historyModalApi] = useVbenModal({
  connectedComponent: VersionHistoryModal,
  destroyOnClose: true,
});

const evalDrawerRef = ref<{
  show: (definition: AgentApi.Definition) => void;
}>();

function onCreate() {
  formModalApi.setData({ copyOf: null, definition: null }).open();
}

function onEdit(group: DefinitionGroup) {
  formModalApi.setData({ copyOf: null, definition: group.editTarget }).open();
}

function onCopy(group: DefinitionGroup) {
  formModalApi.setData({ copyOf: group.editTarget, definition: null }).open();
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

function onEval(group: DefinitionGroup) {
  evalDrawerRef.value?.show(group.editTarget);
}

/** 可删除目标：仅草稿版本；已发布版本需先下线 */
function deleteTarget(group: DefinitionGroup): AgentApi.Definition | null {
  return group.editTarget.status === 'draft' ? group.editTarget : null;
}

function onDelete(group: DefinitionGroup) {
  const target = deleteTarget(group);
  if (!target) return;
  const statusLabel = definitionStatusMeta(target.status).label;
  AntModal.confirm({
    title: '删除版本',
    content: `确定删除 Key「${group.key}」的 v${target.version}（${statusLabel}）？删除后不可恢复，历史运行记录仍会保留。`,
    okText: '删除',
    okButtonProps: { danger: true },
    maskClosable: false,
    onOk: async () => {
      try {
        await deleteDefinition(target.id);
        message.success(`已删除 v${target.version}`);
        gridApi.query();
      } catch (error) {
        // 422（已发布 / 运行中会话）等后端可读原因由拦截器统一弹出
        if (!isHandledHttpError(error)) {
          message.error(readErrorMessage(error));
        }
      }
    },
  });
}

/** 删除同一 key 的全部版本；存在已发布版本时入口置灰，点击由 handler 内拦截 */
function onDeleteAll(group: DefinitionGroup) {
  if (group.published) return;
  const versionLabels = group.versions
    .toSorted((a, b) => a.version - b.version)
    .map((v) => `v${v.version}`)
    .join('、');
  AntModal.confirm({
    title: '删除全部版本',
    content: `确定删除 Key「${group.key}」的全部 ${group.versions.length} 个版本（${versionLabels}）？删除后不可恢复，历史运行记录仍会保留。`,
    okText: '删除全部版本',
    okButtonProps: { danger: true },
    maskClosable: false,
    onOk: async () => {
      try {
        const result = await deleteDefinitionVersions(group.editTarget.id);
        message.success(`已删除 ${result.deleted} 个版本`);
        gridApi.query();
      } catch (error) {
        // 422（已发布 / 运行中会话）等后端可读原因由拦截器统一弹出
        if (!isHandledHttpError(error)) {
          message.error(readErrorMessage(error));
        }
      }
    },
  });
}

function onUnpublish(group: DefinitionGroup) {
  const target = group.published;
  if (!target) return;
  AntModal.confirm({
    title: '下线 Agent',
    content: `下线后「${group.name}」v${target.version} 将不再参与路由，工作台新建会话不会再命中它；已进行中的历史会话不受影响。`,
    okText: '下线',
    maskClosable: false,
    onOk: async () => {
      try {
        const saved = await unpublishDefinition(target.id);
        message.success(`已下线 v${saved.version}`);
        applySavedDefinition(saved);
        gridApi.query();
      } catch (error) {
        if (!isHandledHttpError(error)) {
          message.error(readErrorMessage(error));
        }
      }
    },
  });
}

/** 用下线接口返回的整条定义 DTO 刷新本地对应版本 */
function applySavedDefinition(saved: AgentApi.Definition) {
  const group = groups.value.find((item) => item.key === saved.key);
  const version = group?.versions.find((item) => item.id === saved.id);
  if (version) Object.assign(version, saved);
}

/**
 * 行操作：高频（编辑 / 发布 / 下线 / 删除版本）行内展示，
 * 低频（评测 / 复制为草稿 / 历史 / 删除全部版本）收进「更多」下拉。
 */
function rowActions(row: DefinitionGroup) {
  const deletable = deleteTarget(row);
  const allDeletable = !row.published;
  return {
    actions: [
      {
        text: '编辑',
        auth: ['Agent:Definition:Edit'],
        onClick: () => onEdit(row),
      },
      {
        text: '发布',
        auth: ['Agent:Definition:Publish'],
        ifShow: Boolean(row.publishTarget),
        onClick: () => onPublish(row),
      },
      {
        text: '下线',
        auth: ['Agent:Definition:Edit'],
        ifShow: Boolean(row.published),
        onClick: () => onUnpublish(row),
      },
      {
        text: '删除版本',
        icon: 'lucide:trash-2',
        danger: true,
        auth: ['Agent:Definition:Edit'],
        // 不使用原生 disabled：disabled 会置 pointer-events:none，Radix tooltip 收不到
        // 悬停事件导致原因不可见；这里保留指针事件使悬停提示可见，点击由 onDelete 内拦截。
        class: deletable ? undefined : 'cursor-not-allowed opacity-50',
        tooltip: deletable ? undefined : '已发布版本不能删除，请先下线',
        onClick: () => onDelete(row),
      },
    ],
    dropdownActions: [
      {
        text: '评测',
        auth: ['Agent:Definition:List'],
        onClick: () => onEval(row),
      },
      {
        text: '复制为草稿',
        icon: 'lucide:copy',
        auth: ['Agent:Definition:Edit'],
        onClick: () => onCopy(row),
      },
      {
        text: '历史',
        icon: 'lucide:history',
        onClick: () => onHistory(row),
      },
      {
        text: '删除全部版本',
        icon: 'lucide:trash-2',
        danger: true,
        auth: ['Agent:Definition:Edit'],
        // 同入口径：不用原生 disabled，置灰类 + tooltip，点击由 onDeleteAll 内拦截
        class: allDeletable ? undefined : 'cursor-not-allowed opacity-50',
        tooltip: allDeletable ? undefined : '请先下线已发布版本',
        onClick: () => onDeleteAll(row),
      },
    ],
  };
}

function onExport() {
  exportCsv(
    'agent-definitions',
    definitionExportColumns,
    buildExportRows(groups.value),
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
          已发布 v{{ row.published.version }}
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
        <VbenTableAction v-bind="rowActions(row)" align="center" />
      </template>
    </Grid>

    <FormModal @success="gridApi.query()" />
    <HistoryModal />
    <EvalDrawer ref="evalDrawerRef" />
  </Page>
</template>
