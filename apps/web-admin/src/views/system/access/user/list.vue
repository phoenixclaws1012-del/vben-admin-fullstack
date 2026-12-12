<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { Recordable } from '@vben/types';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemUserApi } from '#/api';

import { ref } from 'vue';

import { Page, Tree, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Card, Dropdown, InputSearch, Modal } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid, VbenTableAction } from '#/adapter/vxe-table';
import { deleteUser, exportUsers, getUserList, updateUser } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { createDateRangeCodec } from '#/utils/date-range-codec';
import { message } from '#/utils/message';

import { useColumns, useGridFormSchema } from './data';
import { useBatchActions } from './modules/batch-actions';
import BatchDept from './modules/batch-dept.vue';
import BatchPosts from './modules/batch-posts.vue';
import Detail from './modules/detail.vue';
import Form from './modules/form.vue';
import History from './modules/history.vue';
import ImportModalComponent from './modules/import-modal.vue';
import ResetPassword from './modules/reset-password.vue';
import { useDeptTree } from './modules/use-dept-tree';

/**
 * 用户管理：左侧部门树筛选，右侧列表做增删改查与批量操作。
 *
 * 拆分为三个部分：表格配置在 `data.ts`，批量操作在 `modules/batch-actions.ts`，
 * 部门树在 `modules/use-dept-tree.ts`；页面只保留编排与行内动作。
 */
interface UserSearchFormValues extends Record<string, unknown> {
  createTime?: [Dayjs, Dayjs];
}

const userSearchCodec = createDateRangeCodec<UserSearchFormValues>()({
  endField: 'endTime',
  rangeField: 'createTime',
  startField: 'startTime',
});

type UserSearchSubmitValues = ReturnType<typeof userSearchCodec.encode>;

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

/** 左侧部门树：选中后按部门过滤列表 */
const { deptList, inputSearchValue, selectDept } = useDeptTree((deptId) => {
  selectedDeptId.value = deptId;
  gridApi.query();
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

/** 表格勾选结果：优先 checkbox API，降级到 selected API */
function selectedUserIds() {
  const rows =
    (gridApi.grid as any)?.getCheckboxRecords?.() ??
    (gridApi.grid as any)?.getSelectedRecords?.() ??
    [];
  return (rows as SystemUserApi.SystemUser[]).map((row) => row.id);
}

const { batchMenu } = useBatchActions({
  getIds: selectedUserIds,
  openBatchDept: (payload) => batchDeptModalApi.setData(payload).open(),
  openBatchPosts: (payload) => batchPostsModalApi.setData(payload).open(),
  refresh: () => onRefresh(),
});

function onCreate() {
  formDrawerApi.setData(null).open();
}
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
      <Card class="w-[220px] shrink-0">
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

      <div class="ml-4 min-w-0 flex-1">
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
