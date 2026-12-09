<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';

import { Page, useVbenDrawer } from '@vben/common-ui';
import { IconifyIcon, Plus } from '@vben/icons';
import { $t } from '@vben/locales';

import { MenuBadge } from '@vben-core/menu-ui';

import { Button } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteMenu,
  getMenuList,
  sortMenus,
  SystemMenuApi,
} from '#/api/system/menu';
import { message } from '#/utils/message';
import { collectFlatOrderChanges, flattenTree } from '#/utils/tree-order';

import { getMenuTypeOptions, useColumns } from './data';
import Form from './modules/form.vue';
import Impact from './modules/impact.vue';
import Trash from './modules/trash.vue';

const [FormDrawer, formDrawerApi] = useVbenDrawer({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [ImpactDrawer, impactDrawerApi] = useVbenDrawer({
  connectedComponent: Impact,
  destroyOnClose: true,
});

const [TrashDrawer, trashDrawerApi] = useVbenDrawer({
  connectedComponent: Trash,
  destroyOnClose: true,
});

type MenuSearchValues = {
  status?: number | string;
  title?: string;
  type?: string;
};

/** 后端返回完整菜单树，这里按条件筛出命中节点并保留其祖先 */
function filterMenuTree(
  nodes: SystemMenuApi.SystemMenu[],
  params: MenuSearchValues,
): SystemMenuApi.SystemMenu[] {
  const keyword = params.title?.trim().toLowerCase();
  const match = (node: SystemMenuApi.SystemMenu) => {
    const name = String($t(node.meta?.title ?? node.name ?? '')).toLowerCase();
    if (keyword && !name.includes(keyword)) {
      return false;
    }
    if (params.type && node.type !== params.type) {
      return false;
    }
    if (
      params.status !== undefined &&
      params.status !== '' &&
      Number(node.status) !== Number(params.status)
    ) {
      return false;
    }
    return true;
  };
  const result: SystemMenuApi.SystemMenu[] = [];
  for (const node of nodes) {
    const children = node.children?.length
      ? filterMenuTree(node.children, params)
      : [];
    if (match(node) || children.length > 0) {
      result.push({ ...node, children });
    }
  }
  return result;
}

/** 拖拽结束后按新顺序保存同级 sort */
async function onRowDragEnd() {
  const rows = (gridApi.grid?.getTableData()?.fullData ??
    []) as SystemMenuApi.SystemMenu[];
  const items = collectFlatOrderChanges(flattenTree(rows));
  if (items.length === 0) return;
  try {
    await sortMenus(items);
    message.success($t('system.menu.sortSuccess'));
  } catch {
    message.error($t('system.menu.sortFailed'));
  }
  gridApi.query();
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: [
      {
        component: 'Input',
        componentProps: { allowClear: true },
        fieldName: 'title',
        label: $t('system.menu.menuTitle'),
      },
      {
        component: 'Select',
        componentProps: {
          allowClear: true,
          options: [
            { label: $t('common.enabled'), value: 1 },
            { label: $t('common.disabled'), value: 0 },
          ],
        },
        fieldName: 'status',
        label: $t('system.menu.status'),
      },
      {
        component: 'Select',
        componentProps: {
          allowClear: true,
          options: getMenuTypeOptions().map(({ label, value }) => ({
            label,
            value,
          })),
        },
        fieldName: 'type',
        label: $t('system.menu.type'),
      },
    ],
    submitOnChange: true,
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
        query: async (_params, formValues: MenuSearchValues) => {
          const tree = filterMenuTree(await getMenuList(), formValues ?? {});
          return flattenTree(tree);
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
      search: true,
      zoom: true,
    },
    treeConfig: {
      parentField: 'pid',
      rowField: 'id',
      transform: true,
    },
  } as VxeTableGridOptions,
  gridEvents: {
    rowDragend: () => {
      void onRowDragEnd();
    },
  },
});

function onActionClick({
  code,
  row,
}: OnActionClickParams<SystemMenuApi.SystemMenu>) {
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
    case 'impact': {
      impactDrawerApi.setData(row).open();
      break;
    }
    default: {
      break;
    }
  }
}

function onRefresh() {
  gridApi.query();
}
function onEdit(row: SystemMenuApi.SystemMenu) {
  formDrawerApi.setData(row).open();
}
function onCreate() {
  formDrawerApi.setData({}).open();
}
function onAppend(row: SystemMenuApi.SystemMenu) {
  formDrawerApi.setData({ pid: row.id }).open();
}

function onDelete(row: SystemMenuApi.SystemMenu) {
  const hideLoading = message.loading({
    content: $t('ui.actionMessage.deleting', [row.name]),
    duration: 0,
    key: 'action_process_msg',
  });
  deleteMenu(row.id)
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
</script>
<template>
  <Page auto-content-height>
    <FormDrawer @success="onRefresh" />
    <ImpactDrawer />
    <TrashDrawer @success="onRefresh" />
    <Grid>
      <template #toolbar-tools>
        <Button
          v-access:code="'System:Menu:Create'"
          type="primary"
          @click="onCreate"
        >
          <Plus class="size-5" />
          {{ $t('ui.actionTitle.create', [$t('system.menu.name')]) }}
        </Button>
        <Button
          v-access:code="'System:Menu:List'"
          class="ml-2"
          @click="trashDrawerApi.open()"
        >
          {{ $t('system.menu.trash') }}
        </Button>
      </template>
      <template #title="{ row }">
        <div class="flex w-full items-center gap-1">
          <div class="size-5 shrink-0">
            <IconifyIcon
              v-if="row.type === 'button'"
              icon="carbon:security"
              class="size-full"
            />
            <IconifyIcon
              v-else-if="row.meta?.icon"
              :icon="row.meta?.icon || 'carbon:circle-dash'"
              class="size-full"
            />
          </div>
          <span class="flex-auto">{{ $t(row.meta?.title) }}</span>
          <div class="items-center justify-end"></div>
        </div>
        <MenuBadge
          v-if="row.meta?.badgeType"
          class="menu-badge"
          :badge="row.meta.badge"
          :badge-type="row.meta.badgeType"
          :badge-variants="row.meta.badgeVariants"
        />
      </template>
    </Grid>
  </Page>
</template>
<style lang="scss" scoped>
.menu-badge {
  top: 50%;
  right: 0;
  transform: translateY(-50%);

  & > :deep(div) {
    padding-top: 0;
    padding-bottom: 0;
  }
}
</style>
