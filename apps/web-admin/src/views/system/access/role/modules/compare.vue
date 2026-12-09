<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemRoleApi } from '#/api';

import { computed, nextTick, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, Select, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { compareRolePermissions, getRoleAll } from '#/api';
import { $t } from '#/locales';

const left = ref<SystemRoleApi.SystemRole>();
const roles = ref<SystemRoleApi.SystemRole[]>([]);
const rightId = ref<string>();
const loading = ref(false);
const diff = ref<SystemRoleApi.RolePermissionDiff>();

const rightOptions = computed(() =>
  roles.value
    .filter((role) => role.id !== left.value?.id)
    .map((role) => ({ label: `${role.name}（${role.code}）`, value: role.id })),
);

function createColumns(): VxeTableGridOptions<SystemRoleApi.RolePermissionItem>['columns'] {
  return [
    {
      field: 'title',
      title: $t('system.role.permissionName'),
      formatter: ({ cellValue }) =>
        cellValue?.includes('.') ? $t(cellValue) : cellValue,
    },
    {
      field: 'type',
      title: $t('system.role.permissionType'),
      width: 90,
      formatter: ({ cellValue }) => {
        const label: Record<string, string> = {
          button: $t('system.menu.typeButton'),
          catalog: $t('system.menu.typeCatalog'),
          menu: $t('system.menu.typeMenu'),
        };
        return label[cellValue] ?? cellValue;
      },
    },
    {
      field: 'authCode',
      title: $t('system.role.permissionCode'),
      width: 220,
    },
  ];
}

const gridOptions = {
  columns: createColumns(),
  data: [],
  height: 240,
  pagerConfig: { enabled: false },
  rowConfig: { keyField: 'id' },
} as VxeTableGridOptions<SystemRoleApi.RolePermissionItem>;

const [AddedGrid, addedGridApi] = useVbenVxeGrid({
  gridOptions: {
    ...gridOptions,
    columns: createColumns(),
  },
});

const [RemovedGrid, removedGridApi] = useVbenVxeGrid({
  gridOptions: {
    ...gridOptions,
    columns: createColumns(),
  },
});

const [Drawer, drawerApi] = useVbenDrawer({
  class: 'w-[980px] max-w-[94vw]',
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData() as SystemRoleApi.SystemRole | undefined;
    if (!data) return;
    left.value = data;
    diff.value = undefined;
    roles.value = await getRoleAll();
    rightId.value = roles.value.find((role) => role.id !== data.id)?.id;
  },
});

async function onCompare() {
  if (!left.value || !rightId.value) return;
  loading.value = true;
  try {
    const result = await compareRolePermissions(left.value.id, rightId.value);
    diff.value = result;
    await nextTick();
    addedGridApi.setGridOptions({ data: result.added });
    removedGridApi.setGridOptions({ data: result.removed });
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <Drawer :footer="false" :title="$t('system.role.compareTitle')">
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <span class="text-sm text-muted-foreground">{{
            $t('system.role.leftRole')
          }}</span>
          <Tag color="blue">{{ left?.name }}（{{ left?.code }}）</Tag>
        </div>
        <span class="text-muted-foreground/70">→</span>
        <Select
          v-model:value="rightId"
          class="w-[260px]"
          :options="rightOptions"
          :placeholder="$t('system.role.rightRolePlaceholder')"
        />
        <Button :loading="loading" type="primary" @click="onCompare">
          {{ $t('system.role.doCompare') }}
        </Button>
      </div>

      <template v-if="diff">
        <div class="grid grid-cols-3 gap-3">
          <div class="rounded-lg border p-3">
            <div class="text-sm text-muted-foreground">
              {{ diff.left.name }}
            </div>
            <div class="text-2xl font-semibold">
              {{ diff.left.permissionCount }}
            </div>
            <div class="text-xs text-muted-foreground">
              {{ $t('system.role.permissionCount') }}
            </div>
          </div>
          <div class="rounded-lg border p-3">
            <div class="text-sm text-muted-foreground">
              {{ diff.right.name }}
            </div>
            <div class="text-2xl font-semibold">
              {{ diff.right.permissionCount }}
            </div>
            <div class="text-xs text-muted-foreground">
              {{ $t('system.role.permissionCount') }}
            </div>
          </div>
          <div class="rounded-lg border p-3">
            <div class="text-sm text-muted-foreground">
              {{ $t('system.role.commonPermissions') }}
            </div>
            <div class="text-2xl font-semibold">{{ diff.common }}</div>
            <div class="text-xs text-muted-foreground">
              {{ $t('system.role.permissionUnit') }}
            </div>
          </div>
        </div>

        <div v-if="diff.added.length > 0">
          <h4 class="mb-2 font-medium text-green-600">
            {{ diff.right.name }} {{ $t('system.role.extraPermissions') }}（{{
              diff.added.length
            }}）
          </h4>
          <AddedGrid />
        </div>
        <div v-if="diff.removed.length > 0">
          <h4 class="mb-2 font-medium text-red-500">
            {{ diff.left.name }} {{ $t('system.role.uniquePermissions') }}（{{
              diff.removed.length
            }}）
          </h4>
          <RemovedGrid />
        </div>
      </template>
    </div>
  </Drawer>
</template>
