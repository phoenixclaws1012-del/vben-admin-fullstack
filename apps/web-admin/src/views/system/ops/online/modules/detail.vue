<script lang="ts" setup>
import type { SystemOnlineApi } from '#/api';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Descriptions } from 'antdv-next';

import { $t } from '#/locales';

const session = ref<SystemOnlineApi.OnlineSession>();
const title = computed(() =>
  session.value
    ? `${$t('system.online.detail')} · ${session.value.username}`
    : $t('system.online.detail'),
);

const items = computed(() => {
  const sessionValue = session.value;
  if (!sessionValue) return [];
  return [
    {
      key: 'username',
      label: $t('system.online.username'),
      children: sessionValue.username,
    },
    {
      key: 'name',
      label: $t('system.online.name'),
      children: sessionValue.name || '-',
    },
    {
      key: 'dept',
      label: $t('system.online.dept'),
      children: sessionValue.deptName || '-',
    },
    {
      key: 'ip',
      label: $t('system.online.ip'),
      children: sessionValue.ip,
    },
    {
      key: 'browser',
      label: $t('system.online.browser'),
      children: sessionValue.browser,
    },
    {
      key: 'os',
      label: $t('system.online.os'),
      children: sessionValue.os,
    },
    {
      key: 'loginTime',
      label: $t('system.online.loginTime'),
      children: sessionValue.loginTime,
    },
    {
      key: 'lastActiveAt',
      label: $t('system.online.lastActiveAt'),
      children: sessionValue.lastActiveAt,
    },
    {
      key: 'userAgent',
      label: $t('system.online.userAgent'),
      children: sessionValue.userAgent || '-',
    },
  ];
});

const [Drawer, drawerApi] = useVbenDrawer<SystemOnlineApi.OnlineSession>({
  onOpenChange(isOpen) {
    if (isOpen) {
      session.value = drawerApi.getData();
    }
  },
});

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="title" class="w-[640px] max-w-[94vw]">
    <div v-if="session" class="p-4">
      <Descriptions bordered :column="1" :items="items" size="small" />
    </div>
  </Drawer>
</template>
