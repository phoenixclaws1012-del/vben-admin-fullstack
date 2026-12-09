<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { SystemDeptApi } from '#/api/system/dept';

import { ref } from 'vue';

import { Page, useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Switch } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { deleteDept, getDeptList, sortDepts } from '#/api/system/dept';
import { $t } from '#/locales';
import { message } from '#/utils/message';
import { collectFlatOrderChanges, flattenTree } from '#/utils/tree-order';

import { useColumns } from './data';
import Form from './modules/form.vue';
import LeaderLog from './modules/leader-log.vue';
import Merge from './modules/merge.vue';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [MergeModal, mergeModalApi] = useVbenModal({
  connectedComponent: Merge,
  destroyOnClose: true,
});

const [LeaderLogDrawer, leaderLogDrawerApi] = useVbenDrawer({
  connectedComponent: LeaderLog,
  destroyOnClose: true,
});

/** 是否只看负责人空缺（未设置或负责人已停用）的部门 */
const onlyLeaderMissing = ref(false);
/** 负责人待处理的部门数量，用于提示 */
const leaderMissingCount = ref(0);

/**
 * 判断部门是否需要处理负责人：未绑定，或绑定的负责人已停用。
 *
 * @param dept 部门节点
 */
function needsLeaderAttention(dept: SystemDeptApi.SystemDept): boolean {
  return !dept.leaderId || dept.leaderStatus === 0;
}

/**
 * 统计负责人待处理的部门数量。
 *
 * @param nodes 部门树
 */
function countLeaderMissing(nodes: SystemDeptApi.SystemDept[]): number {
  return nodes.reduce(
    (total, node) =>
      total +
      (needsLeaderAttention(node) ? 1 : 0) +
      countLeaderMissing(node.children ?? []),
    0,
  );
}

/**
 * 过滤出负责人待处理的部门，同时保留其上级节点以维持层级。
 *
 * @param nodes 部门树
 */
function filterLeaderMissing(
  nodes: SystemDeptApi.SystemDept[],
): SystemDeptApi.SystemDept[] {
  const result: SystemDeptApi.SystemDept[] = [];
  for (const node of nodes) {
    const children = filterLeaderMissing(node.children ?? []);
    if (needsLeaderAttention(node) || children.length > 0) {
      result.push({ ...node, children });
    }
  }
  return result;
}

/**
 * 切换「只看负责人空缺」，切换时顺带关闭拖拽，避免筛选后的顺序被误保存。
 */
function onLeaderMissingChange() {
  gridApi.setGridOptions({
    rowConfig: { drag: !onlyLeaderMissing.value },
  });
  refreshGrid();
}

/**
 * 编辑部门
 * @param row
 */
function onEdit(row: SystemDeptApi.SystemDept) {
  formModalApi.setData(row).open();
}

/**
 * 添加下级部门
 * @param row
 */
function onAppend(row: SystemDeptApi.SystemDept) {
  formModalApi.setData({ pid: row.id }).open();
}

/**
 * 创建新部门
 */
function onCreate() {
  formModalApi.setData(null).open();
}

/**
 * 删除部门
 * @param row
 */
function onDelete(row: SystemDeptApi.SystemDept) {
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deleting', [row.name]),
    duration: 0,
    key: 'action_process_msg',
  });
  deleteDept(row.id)
    .then(() => {
      message.success({
        content: $t('ui.actionMessage.deleteSuccess', [row.name]),
        key: 'action_process_msg',
      });
      refreshGrid();
    })
    .catch(() => {
      hideLoading();
    });
}

/**
 * 表格操作按钮的回调函数
 */
function onActionClick({
  code,
  row,
}: OnActionClickParams<SystemDeptApi.SystemDept>) {
  switch (code) {
    case 'append': {
      onAppend(row);
      break;
    }
    case 'delete': {
      onDelete(row);
      break;
    }
    case 'edit': {
      onEdit(row);
      break;
    }
    case 'leaderLog': {
      leaderLogDrawerApi.setData(row).open();
      break;
    }
    case 'merge': {
      mergeModalApi.setData(row).open();
      break;
    }
  }
}

/** 拖拽结束后按新顺序保存同级 sort */
async function onRowDragEnd() {
  const rows = (gridApi.grid?.getTableData()?.fullData ??
    []) as SystemDeptApi.SystemDept[];
  const items = collectFlatOrderChanges(flattenTree(rows));
  if (items.length === 0) return;
  try {
    await sortDepts(items);
    message.success($t('system.dept.sortSuccess'));
  } catch {
    message.error($t('system.dept.sortFailed'));
  }
  refreshGrid();
}

const [Grid, gridApi] = useVbenVxeGrid({
  gridEvents: {
    rowDragend: () => {
      void onRowDragEnd();
    },
  },
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    pagerConfig: {
      enabled: false,
    },
    proxyConfig: {
      ajax: {
        query: async (_params) => {
          const tree = await getDeptList();
          leaderMissingCount.value = countLeaderMissing(tree);
          const data = onlyLeaderMissing.value
            ? filterLeaderMissing(tree)
            : tree;
          return flattenTree(data);
        },
      },
    },
    rowConfig: {
      drag: true,
      keyField: 'id',
    },
    rowDragConfig: {
      animation: true,
      isCrossDrag: false,
      isPeerDrag: true,
      isSelfToChildDrag: false,
      showIcon: true,
      trigger: 'cell',
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      zoom: true,
    },
    treeConfig: {
      parentField: 'pid',
      rowField: 'id',
      transform: true,
    },
  } as VxeTableGridOptions,
});

/**
 * 刷新表格
 */
function refreshGrid() {
  gridApi.query();
}
</script>
<template>
  <Page auto-content-height>
    <FormModal @success="refreshGrid" />
    <LeaderLogDrawer />
    <MergeModal @success="refreshGrid" />
    <Grid table-title="部门列表">
      <template #toolbar-tools>
        <label
          class="mr-2 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"
        >
          <Switch
            size="small"
            :checked="onlyLeaderMissing"
            @change="
              (checked) => {
                onlyLeaderMissing = Boolean(checked);
                onLeaderMissingChange();
              }
            "
          />
          <span>
            {{ $t('system.dept.leaderMissingFilter') }}
            <span v-if="leaderMissingCount > 0" class="text-amber-600">
              ({{ leaderMissingCount }})
            </span>
          </span>
        </label>
        <Button
          v-access:code="'System:Dept:Create'"
          type="primary"
          @click="onCreate"
        >
          <Plus class="size-5" />
          {{ $t('ui.actionTitle.create', [$t('system.dept.name')]) }}
        </Button>
      </template>
    </Grid>
  </Page>
</template>
