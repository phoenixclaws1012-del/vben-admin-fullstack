<script lang="ts" setup>
import type { SystemUserApi } from '#/api/system/user';

import { computed, ref } from 'vue';

import { useVbenDrawer, VbenDescriptions } from '@vben/common-ui';

import { Spin } from 'antdv-next';

import { getUserDetail } from '#/api';
import { $t } from '#/locales';

import { useDescriptionItems } from '../data';

const detailData = ref<SystemUserApi.SystemUser>();
const loading = ref(false);

const items = computed(() => useDescriptionItems(detailData.value));

const [Drawer, drawerApi] = useVbenDrawer<SystemUserApi.SystemUser>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const row = drawerApi.getData();
    if (!row) return;
    // 先用列表行数据兜底展示，详情接口返回后再覆盖，避免抽屉空白
    detailData.value = row;
    loading.value = true;
    try {
      detailData.value = await getUserDetail(row.id);
    } finally {
      loading.value = false;
    }
  },
});

defineExpose({ drawerApi });
</script>
<template>
  <Drawer :footer="false" :title="$t('common.detail')">
    <Spin :spinning="loading">
      <VbenDescriptions bordered :column="1" :items="items" />
    </Spin>
  </Drawer>
</template>
