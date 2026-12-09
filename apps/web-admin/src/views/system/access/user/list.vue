<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { Recordable } from '@vben/types';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemDeptApi, SystemUserApi } from '#/api';

import { h, onMounted, ref, watch } from 'vue';

import { Page, Tree, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Card, Dropdown, InputSearch, Modal } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid, VbenTableAction } from '#/adapter/vxe-table';
import {
  batchDeleteUsers,
  batchUpdateUserStatus,
  deleteUser,
  exportUsers,
  getDeptList,
  getUserLeaderDeptImpacts,
  getUserList,
  updateUser,
} from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { createDateRangeCodec } from '#/utils/date-range-codec';
import { message } from '#/utils/message';

import { useColumns, useGridFormSchema } from './data';
import BatchDept from './modules/batch-dept.vue';
import BatchPosts from './modules/batch-posts.vue';
import Detail from './modules/detail.vue';
import Form from './modules/form.vue';
import History from './modules/history.vue';
import ImportModalComponent from './modules/import-modal.vue';
import ResetPassword from './modules/reset-password.vue';

interface UserSearchFormValues extends Record<string, unknown> {
  createTime?: [Dayjs, Dayjs];
}

const userSearchCodec = createDateRangeCodec<UserSearchFormValues>()({
  endField: 'endTime',
  rangeField: 'createTime',
  startField: 'startTime',
});

type UserSearchSubmitValues = ReturnType<typeof userSearchCodec.encode>;

const deptList = ref<SystemDeptApi.SystemDept[]>([]);
const inputSearchValue = ref('');
const selectedDeptId = ref<string>('');
const exporting = ref(false);
const selectedIds = ref<string[]>([]);

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [DetailDrawer, detailDrawerApi] = useVbenDrawer({
  connectedComponent: Detail,
  destroyOnClose: true,
});

const [HistoryDrawer, historyDrawerApi] = useVbenDrawer({
  connectedComponent: History,
  destroyOnClose: true,
});

const [ImportModal, importModalApi] = useVbenModal({
  connectedComponent: ImportModalComponent,
  destroyOnClose: true,
});

const [BatchPostsModal, batchPostsModalApi] = useVbenModal({
  connectedComponent: BatchPosts,
  destroyOnClose: true,
});

const [BatchDeptModal, batchDeptModalApi] = useVbenModal({
  connectedComponent: BatchDept,
  destroyOnClose: true,
});

const [ResetPasswordModal, resetPasswordModalApi] = useVbenModal({
  connectedComponent: ResetPassword,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    codec: userSearchCodec,
    schema: useGridFormSchema(),
    submitOnChange: false,
  },
  gridOptions: {
    columns: useColumns(onStatusChange),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues: UserSearchSubmitValues) => {
          return await getUserList({
            page: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
            deptId: selectedDeptId.value || undefined,
          });
        },
      },
    },
    rowConfig: {
      keyField: 'id',
    },

    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<SystemUserApi.SystemUser>,
  gridEvents: {
    checkboxAll: ({ records }: { records: SystemUserApi.SystemUser[] }) =>
      updateSelected(records),
    checkboxChange: ({ records }: { records: SystemUserApi.SystemUser[] }) =>
      updateSelected(records),
  },
});

/**
 * 将Antd的Modal.confirm封装为promise，方便在异步函数中调用。
 * @param content 提示内容
 * @param title 提示标题
 */
function confirm(content: string, title: string) {
  return new Promise((reslove, reject) => {
    Modal.confirm({
      content,
      onCancel() {
        reject(new Error('已取消'));
      },
      onOk() {
        reslove(true);
      },
      title,
    });
  });
}

/**
 * 状态开关即将改变
 * @param newStatus 期望改变的状态值
 * @param row 行数据
 * @returns 返回false则中止改变，返回其他值（undefined、true）则允许改变
 */
async function onStatusChange(
  newStatus: number,
  row: SystemUserApi.SystemUser,
) {
  const status: Recordable<string> = {
    0: '禁用',
    1: '启用',
  };
  try {
    await confirm(
      `你要将${row.name}的状态切换为 【${status[newStatus.toString()]}】 吗？`,
      `切换状态`,
    );
    await updateUser(row.id, { status: newStatus as 0 | 1 });
    return true;
  } catch {
    return false;
  }
}

function onEdit(row: SystemUserApi.SystemUser) {
  formDrawerApi.setData(row).open();
}

function onDetail(row: SystemUserApi.SystemUser) {
  detailDrawerApi.setData(row).open();
}

function onHistory(row: SystemUserApi.SystemUser) {
  historyDrawerApi.setData(row).open();
}

function onDelete(row: SystemUserApi.SystemUser) {
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deleting', [row.name]),
    duration: 0,
    key: 'action_process_msg',
  });
  deleteUser(row.id)
    .then(() => {
      message.success({
        content: $t('ui.actionMessage.deleteSuccess', [row.name]),
        key: 'action_process_msg',
      });
      onRefresh();
    })
    .catch(() => {
      hideLoading();
    });
}

function onResetPassword(row: SystemUserApi.SystemUser) {
  resetPasswordModalApi.setData(row).open();
}

function updateSelected(records: SystemUserApi.SystemUser[]) {
  selectedIds.value = records.map((row) => row.id);
}

async function clearSelection() {
  selectedIds.value = [];
  await gridApi.grid.clearCheckboxRow?.();
}

function onRefresh() {
  void clearSelection();
  gridApi.query();
}

/** 按当前筛选条件导出 CSV，下载逻辑与浏览器能力解耦，便于后续复用。 */
async function onExport() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const values = await gridApi.formApi.getValues();
    const params = userSearchCodec.encode(values as UserSearchFormValues);
    await exportUsers({
      ...params,
      deptId: selectedDeptId.value || undefined,
    });
    message.success($t('system.transfer.exportQueued'));
  } finally {
    exporting.value = false;
  }
}

function selectedUserIds() {
  const rows =
    (gridApi.grid as any)?.getCheckboxRecords?.() ??
    (gridApi.grid as any)?.getSelectedRecords?.() ??
    [];
  return (rows as SystemUserApi.SystemUser[]).map((row) => row.id);
}

/**
 * 组装批量操作中的负责人影响提示。
 *
 * 只做提示与确认，不做拦截：停用允许继续，删除仍由后端硬拦截。
 *
 * @param intro 引导语
 * @param impacts 受影响用户及其负责部门
 * @returns 可直接用于 Modal.confirm 的内容
 */
function renderLeaderImpacts(
  intro: [string, string],
  impacts: SystemUserApi.UserLeaderDeptImpact[],
) {
  const shown = impacts.slice(0, 8);
  const rest = impacts.length - shown.length;
  return h('div', [
    h('p', { style: 'margin:0' }, intro[0]),
    h('p', { style: 'margin:8px 0 0' }, intro[1]),
    h(
      'ul',
      { style: 'margin:8px 0 0;padding-left:18px;line-height:1.7' },
      shown.map((item) =>
        h('li', `${item.userName}：${item.deptNames.join('、')}`),
      ),
    ),
    rest > 0
      ? h(
          'p',
          { style: 'margin:6px 0 0;color:#999' },
          $t('system.user.leaderImpactMore', [String(rest)]),
        )
      : null,
  ]);
}

/**
 * 查询选中用户中担任部门负责人的部分，失败时降级为不影响流程。
 *
 * @param ids 选中的用户 ID
 */
async function getLeaderImpacts(ids: string[]) {
  return getUserLeaderDeptImpacts(ids).catch(() => []);
}

function showBatchResult(
  result: SystemUserApi.BatchUserResult,
  action: string,
) {
  if (result.failed === 0) {
    message.success(`${action}成功 ${result.success} 个用户`);
    return;
  }
  const details = result.errors
    .slice(0, 10)
    .map((item) => `· ${item.message}`)
    .join('\n');
  Modal.warning({
    content: `成功 ${result.success} 个，失败 ${result.failed} 个。\n${details}`,
    title: `${action}结果`,
  });
}

async function onBatchStatus(status: 0 | 1) {
  const ids = selectedUserIds();
  if (ids.length === 0) {
    message.warning($t('system.user.batchNoSelection'));
    return;
  }
  const action = status === 1 ? '批量启用' : '批量禁用';
  const impacts = status === 0 ? await getLeaderImpacts(ids) : [];
  await new Promise((resolve, reject) => {
    Modal.confirm({
      content:
        impacts.length > 0
          ? renderLeaderImpacts(
              [
                `确定${action}选中的 ${ids.length} 个用户吗？`,
                $t('system.user.leaderImpactDisableIntro'),
              ],
              impacts,
            )
          : `确定${action}选中的 ${ids.length} 个用户吗？`,
      okButtonProps: { danger: status === 0 },
      onCancel: () => reject(new Error('已取消')),
      onOk: () => resolve(true),
      title:
        impacts.length > 0 && status === 0
          ? $t('system.user.leaderImpactBatchTitle')
          : action,
    });
  });
  const result = await batchUpdateUserStatus(ids, status);
  showBatchResult(result, action);
  onRefresh();
}

async function onBatchDelete() {
  const ids = selectedUserIds();
  if (ids.length === 0) {
    message.warning($t('system.user.batchNoSelection'));
    return;
  }
  const impacts = await getLeaderImpacts(ids);
  await new Promise((resolve, reject) => {
    Modal.confirm({
      content:
        impacts.length > 0
          ? renderLeaderImpacts(
              [
                `确定删除选中的 ${ids.length} 个用户吗？此操作不可恢复。`,
                $t('system.user.leaderImpactDeleteIntro'),
              ],
              impacts,
            )
          : `确定删除选中的 ${ids.length} 个用户吗？此操作不可恢复。`,
      okButtonProps: { danger: true },
      onCancel: () => reject(new Error('已取消')),
      onOk: () => resolve(true),
      title: $t('system.user.batchDelete'),
    });
  });
  const result = await batchDeleteUsers(ids);
  showBatchResult(result, '批量删除');
  onRefresh();
}

async function onBatchDept() {
  const ids = selectedUserIds();
  if (ids.length === 0) {
    message.warning($t('system.user.batchNoSelection'));
    return;
  }
  const impacts = await getLeaderImpacts(ids);
  if (impacts.length > 0) {
    try {
      await new Promise((resolve, reject) => {
        Modal.confirm({
          content: renderLeaderImpacts(
            [
              `确定调整选中的 ${ids.length} 个用户吗？`,
              $t('system.user.leaderImpactDeptIntro'),
            ],
            impacts,
          ),
          onCancel: () => reject(new Error('已取消')),
          onOk: () => resolve(true),
          title: $t('system.user.leaderImpactBatchTitle'),
        });
      });
    } catch {
      return;
    }
  }
  batchDeptModalApi.setData({ ids }).open();
}

function onBatchPosts() {
  const ids = selectedUserIds();
  if (ids.length === 0) {
    message.warning($t('system.user.batchNoSelection'));
    return;
  }
  batchPostsModalApi.setData({ ids }).open();
}

const batchMenu = {
  items: [
    { key: 'dept', label: $t('system.user.batchDept') },
    { key: 'posts', label: $t('system.user.batchPosts') },
    { key: 'enable', label: $t('system.user.batchEnable') },
    { key: 'disable', label: $t('system.user.batchDisable') },
    { danger: true, key: 'delete', label: $t('system.user.batchDelete') },
  ],
  onClick: ({ key }: { key: string }) => {
    if (key === 'delete') void onBatchDelete();
    else if (key === 'dept') void onBatchDept();
    else if (key === 'posts') void onBatchPosts();
    else void onBatchStatus(key === 'enable' ? 1 : 0);
  },
};

function onCreate() {
  formDrawerApi.setData(null).open();
}

async function loadDeptList() {
  try {
    const res = await getDeptList();
    deptList.value = res;
  } catch (error) {
    console.error('Failed to load department list:', error);
  }
}

function selectDept(node: unknown) {
  // VbenTree 的 select 事件返回 FlattenedItem，节点 ID 在 id 或 value.id 上
  const item = Array.isArray(node) ? node[0] : node;
  const id =
    item && typeof item === 'object'
      ? ((item as any).id ?? (item as any).value?.id)
      : item;
  selectedDeptId.value = id === undefined || id === null ? '' : String(id);
  gridApi.query();
}

function searchDept(value: string) {
  if (!value) {
    loadDeptList();
    return;
  }
  const filtered = deptList.value.filter((dept) =>
    dept.name.toLowerCase().includes(value.toLowerCase()),
  );
  deptList.value = filtered;
}

onMounted(() => {
  loadDeptList();
});

watch(inputSearchValue, (value) => {
  searchDept(value);
});
</script>
<template>
  <Page auto-content-height>
    <FormDrawer @success="onRefresh" />
    <ResetPasswordModal @success="onRefresh" />
    <DetailDrawer @success="onRefresh" />
    <HistoryDrawer />
    <ImportModal @success="onRefresh" />
    <BatchDeptModal @success="onRefresh" />
    <BatchPostsModal @success="onRefresh" />
    <div class="flex size-full">
      <Card class="w-1/6">
        <InputSearch
          v-model:value="inputSearchValue"
          :placeholder="$t('system.user.placeholder')"
        />
        <Tree
          label-field="name"
          value-field="id"
          :tree-data="deptList"
          :default-expanded-level="2"
          @select="selectDept"
        />
      </Card>

      <div class="w-5/6 ml-4">
        <Grid :table-title="$t('system.user.list')">
          <template #toolbar-tools>
            <TableToolbar>
              <template #buttons>
                <template v-if="selectedIds.length > 0">
                  <span class="text-sm text-muted-foreground">
                    {{ $t('system.user.selectedCount', [selectedIds.length]) }}
                  </span>
                  <Dropdown
                    v-access:code="'System:User:Edit'"
                    :menu="batchMenu"
                  >
                    <Button>
                      {{ $t('system.user.batchOperation') }}
                    </Button>
                  </Dropdown>
                </template>
                <Button
                  v-access:code="'System:User:Create'"
                  type="primary"
                  @click="onCreate"
                >
                  <Plus class="size-5" />
                  {{ $t('ui.actionTitle.create', [$t('system.user.name')]) }}
                </Button>
              </template>
              <template #icons>
                <VxeButton
                  v-access:code="'System:User:Create'"
                  circle
                  icon="vxe-icon-upload"
                  :title="$t('system.user.import')"
                  @click="importModalApi.open()"
                />
                <VxeButton
                  v-access:code="'System:User:List'"
                  circle
                  icon="vxe-icon-download"
                  :loading="exporting"
                  :title="$t('system.user.export')"
                  @click="onExport"
                />
              </template>
            </TableToolbar>
          </template>
          <template #action="{ row }">
            <VbenTableAction
              :actions="[
                {
                  text: $t('common.detail'),
                  icon: 'lucide:eye',
                  auth: ['System:User:List'],
                  onClick: () => onDetail(row),
                },
                {
                  text: $t('common.edit'),
                  icon: 'lucide:edit',
                  auth: ['System:User:Edit'],
                  onClick: () => onEdit(row),
                },
              ]"
              :dropdown-actions="[
                {
                  text: $t('system.user.resetPassword'),
                  icon: 'lucide:key-round',
                  auth: ['System:User:ResetPwd'],
                  onClick: () => onResetPassword(row),
                },
                {
                  text: $t('system.user.history'),
                  icon: 'lucide:history',
                  auth: ['System:User:List'],
                  onClick: () => onHistory(row),
                },
                {
                  text: $t('common.delete'),
                  icon: 'lucide:trash-2',
                  danger: true,
                  popConfirm: {
                    title: $t('ui.actionMessage.deleteConfirm', [row.name]),
                    confirm: () => onDelete(row),
                  },
                  auth: ['System:User:Delete'],
                },
              ]"
              align="center"
            />
          </template>
        </Grid>
      </div>
    </div>
  </Page>
</template>
