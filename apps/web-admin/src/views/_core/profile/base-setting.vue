<script lang="ts" setup>
import type { BasicOption } from '@vben/types';

import type { VbenFormSchema } from '#/adapter/form';

import { computed, onMounted, ref } from 'vue';

import { ProfileBaseSetting } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { Avatar, Button } from 'antdv-next';

import { getUserInfoApi, updateProfileApi, uploadAvatarApi } from '#/api';
import { useAuthStore } from '#/store';
import { message } from '#/utils/message';

const profileBaseSettingRef = ref();
const authStore = useAuthStore();
const userStore = useUserStore();
const avatarInput = ref<HTMLInputElement>();
const uploading = ref(false);

const avatarUrl = computed(() => userStore.userInfo?.avatar || undefined);

function chooseAvatar() {
  avatarInput.value?.click();
}

async function onAvatarChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    message.warning('仅支持 JPG/PNG/WebP 图片');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    message.warning('图片不能超过 2MB');
    return;
  }
  uploading.value = true;
  try {
    await uploadAvatarApi(file);
    await authStore.fetchUserInfo();
    message.success('头像已更新');
  } finally {
    uploading.value = false;
  }
}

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
  <div>
    <div class="mb-6 flex items-center gap-4">
      <Avatar :size="64" :src="avatarUrl">
        {{ userStore.userInfo?.realName?.slice(0, 1) ?? 'U' }}
      </Avatar>
      <div class="flex flex-col items-start gap-1">
        <Button :loading="uploading" @click="chooseAvatar">更换头像</Button>
        <span class="text-xs text-muted-foreground">
          支持 JPG/PNG/WebP，2MB 以内
        </span>
      </div>
      <input
        ref="avatarInput"
        accept="image/jpeg,image/png,image/webp"
        class="hidden"
        type="file"
        @change="onAvatarChange"
      />
    </div>
    <ProfileBaseSetting
      ref="profileBaseSettingRef"
      :form-schema="formSchema"
      @submit="handleSubmit"
    />
  </div>
</template>
