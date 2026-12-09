<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';

import { Profile } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { Alert } from 'antdv-next';

import ProfileBase from './base-setting.vue';
import ProfileNotificationSetting from './notification-setting.vue';
import ProfilePasswordSetting from './password-setting.vue';
import ProfileSecuritySetting from './security-setting.vue';

const route = useRoute();
const userStore = useUserStore();

const forcePassword = computed(() => route.query.forcePassword === '1');
const tabsValue = ref<string>(forcePassword.value ? 'password' : 'basic');

const allTabs = [
  {
    label: '基本设置',
    value: 'basic',
  },
  {
    label: '安全设置',
    value: 'security',
  },
  {
    label: '修改密码',
    value: 'password',
  },
  {
    label: '新消息提醒',
    value: 'notice',
  },
];

const tabs = computed(() =>
  forcePassword.value
    ? allTabs.filter((tab) => tab.value === 'password')
    : allTabs,
);
</script>
<template>
  <Profile
    v-model:model-value="tabsValue"
    title="个人中心"
    :user-info="userStore.userInfo"
    :tabs="tabs"
  >
    <template #content>
      <Alert
        v-if="forcePassword"
        class="mb-4"
        message="密码为初始密码或已超过有效期，请先修改；修改成功后需要重新登录。"
        show-icon
        type="warning"
      />
      <ProfileBase v-if="tabsValue === 'basic'" />
      <ProfileSecuritySetting v-if="tabsValue === 'security'" />
      <ProfilePasswordSetting v-if="tabsValue === 'password'" />
      <ProfileNotificationSetting v-if="tabsValue === 'notice'" />
    </template>
  </Profile>
</template>
