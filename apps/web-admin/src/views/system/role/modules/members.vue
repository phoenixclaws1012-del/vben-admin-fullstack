<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemRoleApi } from '#/api';

import { computed, nextTick, ref } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getRoleMembers } from '#/api';
import { $t } from '#/locales';

interface MemberSearchValues extends Record<string, unknown> {
  name?: string;
}

const role = ref<SystemRoleApi.SystemRole>();

const title = computed(() =>
  role.value
    ? `${$t('system.role.members')} · ${role.value.name}`
    : $t('system.role.members'),
);

const [Drawer, drawerApi] = useVbenDrawer<SystemRoleApi.SystemRole>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    role.value = drawerApi.getData();
    await nextTick();
    gridApi.query();
  },
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: [
      {
        component: 'Input',
        componentProps: {
          placeholder: $t('system.role.memberSearch'),
        },
        fieldName: 'name',
        label: $t('system.role.members'),
      },
    ],
    submitOnChange: true,
  },
  gridOptions: {
    columns: [
      {
        field: 'username',
        title: $t('system.user.account'),
        width: 150,
      },
      {
        field: 'name',
        title: $t('system.user.userName'),
        width: 120,
      },
      {
        field: 'deptName',
        minWidth: 130,
        showOverflow: 'tooltip',
        title: $t('system.user.dept'),
      },
      {
        cellRender: { name: 'CellTag' },
        field: 'status',
        title: $t('system.user.status'),
        width: 90,
      },
      {
        field: 'createTime',
        title: $t('system.user.createTime'),
        width: 170,
      },
    ],
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues: MemberSearchValues) => {
          if (!role.value) {
            return { items: [], total: 0 };
          }
          return await getRoleMembers(role.value.id, {
            name: formValues.name || undefined,
            page: page.currentPage,
            pageSize: page.pageSize,
          });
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
  } as VxeTableGridOptions<SystemRoleApi.RoleMember>,
});

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="title" class="w-[720px] max-w-[92vw]">
    <Page auto-content-height>
      <Grid :table-title="$t('system.role.members')" />
    </Page>
  </Drawer>
</template>
