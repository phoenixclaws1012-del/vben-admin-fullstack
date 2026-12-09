<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemPostApi } from '#/api';

import { computed, nextTick, ref } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getPostMembers } from '#/api';
import { $t } from '#/locales';

interface MemberSearchValues extends Record<string, unknown> {
  name?: string;
}

const post = ref<SystemPostApi.SystemPost>();

const title = computed(() =>
  post.value
    ? `${$t('system.post.members')} · ${post.value.name}`
    : $t('system.post.members'),
);

const [Drawer, drawerApi] = useVbenDrawer<SystemPostApi.SystemPost>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    post.value = drawerApi.getData();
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
          placeholder: $t('system.post.memberSearch'),
        },
        fieldName: 'name',
        label: $t('system.post.members'),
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
          if (!post.value) {
            return { items: [], total: 0 };
          }
          return await getPostMembers(post.value.id, {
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
  } as VxeTableGridOptions<SystemPostApi.PostMember>,
});

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="title" class="w-[720px] max-w-[92vw]">
    <Page auto-content-height>
      <Grid :table-title="$t('system.post.members')" />
    </Page>
  </Drawer>
</template>
