<script lang="ts" setup>
import type { BasicOption } from '@vben/types';

import type { VbenFormSchema } from '#/adapter/form';

import { computed, onMounted, ref } from 'vue';

import { ProfileBaseSetting } from '@vben/common-ui';

import { getUserInfoApi, updateProfileApi } from '#/api';
import { useAuthStore } from '#/store';
import { message } from '#/utils/message';

const profileBaseSettingRef = ref();
const authStore = useAuthStore();

const profile = ref<null | {
  introduction?: string;
  roleNames?: string[];
  roles?: string[];
}>(null);

const roleOptions = computed<BasicOption[]>(() => {
  const roles = profile.value?.roles ?? [];
  const names = profile.value?.roleNames ?? [];
  return roles.map((code, index) => ({
    label: names[index] ?? code,
    value: code,
  }));
});

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      fieldName: 'realName',
      component: 'Input',
      label: '姓名',
      rules: 'required',
    },
    {
      fieldName: 'username',
      component: 'Input',
      componentProps: {
        disabled: true,
      },
      label: '用户名',
    },
    {
      fieldName: 'roles',
      component: 'Select',
      componentProps: {
        disabled: true,
        mode: 'multiple',
        options: roleOptions.value,
      },
      label: '角色',
    },
    {
      fieldName: 'introduction',
      component: 'Textarea',
      componentProps: {
        maxLength: 255,
        rows: 3,
        showCount: true,
      },
      label: '个人简介',
    },
  ];
});

onMounted(async () => {
  const data = await getUserInfoApi();
  profile.value = data;
  profileBaseSettingRef.value.getFormApi().setValues({
    introduction: data.introduction ?? '',
    realName: data.realName,
    roles: data.roles ?? [],
    username: data.username,
  });
});

async function handleSubmit(values: Record<string, any>) {
  try {
    await updateProfileApi({
      introduction: values.introduction,
      realName: values.realName,
    });
    await authStore.fetchUserInfo();
    message.success('个人资料已更新');
  } catch {
    // 错误提示已由请求层统一处理
  }
}
</script>
<template>
  <ProfileBaseSetting
    ref="profileBaseSettingRef"
    :form-schema="formSchema"
    @submit="handleSubmit"
  />
</template>
