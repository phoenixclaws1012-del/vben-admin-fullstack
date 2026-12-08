<script lang="ts" setup>
import type { SystemLogApi } from '#/api';

import { computed, ref } from 'vue';

import { useVbenDrawer, VbenDescriptions } from '@vben/common-ui';

import { $t } from '#/locales';

import { formatParams, useDescriptionItems } from '../data';

const detailData = ref<SystemLogApi.OperationLog>();
const items = computed(() => useDescriptionItems(detailData.value));
const paramsText = computed(() => formatParams(detailData.value?.params));

const [Drawer, drawerApi] = useVbenDrawer<SystemLogApi.OperationLog>({
  onOpenChange(isOpen) {
    if (isOpen) {
      detailData.value = drawerApi.getData();
    }
  },
});

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="$t('system.log.detail')">
    <VbenDescriptions bordered :column="1" :items="items" />
    <div class="mt-4">
      <div class="mb-2 text-sm font-medium">{{ $t('system.log.params') }}</div>
      <pre
        class="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-md bg-gray-100 p-3 text-xs dark:bg-gray-800"
        >{{ paramsText }}</pre>
    </div>
  </Drawer>
</template>
