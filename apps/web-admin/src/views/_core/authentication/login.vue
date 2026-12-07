<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, markRaw, onMounted, ref, useTemplateRef } from 'vue';

import { AuthenticationLogin, SliderCaptcha, z } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { getCaptchaApi } from '#/api/core/auth';
import { useAuthStore } from '#/store';

import CaptchaField from './captcha-field.vue';

defineOptions({ name: 'Login' });

const authStore = useAuthStore();

/** 后端是否开启图形验证码 */
const captchaEnabled = ref(false);

onMounted(async () => {
  const result = await getCaptchaApi().catch(() => null);
  captchaEnabled.value = !!result?.enabled;
});

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: $t('authentication.usernameTip'),
      },
      defaultValue: 'vben',
      fieldName: 'username',
      label: $t('authentication.username'),
      rules: z.string().min(1, { message: $t('authentication.usernameTip') }),
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: $t('authentication.password'),
      },
      defaultValue: '123456',
      fieldName: 'password',
      label: $t('authentication.password'),
      rules: z.string().min(1, { message: $t('authentication.passwordTip') }),
    },
    {
      component: markRaw(SliderCaptcha),
      fieldName: 'captcha',
      rules: z.boolean().refine((value) => value, {
        message: $t('authentication.verifyRequiredTip'),
      }),
    },
    ...(captchaEnabled.value
      ? [
          {
            component: markRaw(CaptchaField),
            defaultValue: { code: '' },
            fieldName: 'captchaAnswer',
            label: $t('authentication.captcha'),
            rules: z
              .any()
              .refine(
                (value: undefined | { code?: string }) =>
                  (value?.code ?? '').trim().length >= 4,
                { message: $t('authentication.captchaTip') },
              ),
          },
        ]
      : []),
  ];
});

const loginRef =
  useTemplateRef<InstanceType<typeof AuthenticationLogin>>('loginRef');

async function onSubmit(params: Recordable<any>) {
  // 滑块验证码只在前端使用；图形验证码开启时随登录一起提交
  const answer = params.captchaAnswer as
    | undefined
    | { code?: string; id?: string };
  const loginParams = {
    password: params.password,
    username: params.username,
    ...(captchaEnabled.value
      ? { captchaCode: answer?.code, captchaId: answer?.id }
      : {}),
  };
  authStore.authLogin(loginParams).catch(() => {
    // 登陆失败，刷新验证码的演示
    const formApi = loginRef.value?.getFormApi();
    // 重置验证码组件的值
    formApi?.setFieldValue('captcha', false, false);
    // 使用表单API获取验证码组件实例，并调用其resume方法来重置验证码
    formApi
      ?.getFieldComponentRef<InstanceType<typeof SliderCaptcha>>('captcha')
      ?.resume();
    // 刷新图形验证码
    formApi
      ?.getFieldComponentRef<{ refresh: () => void }>('captchaAnswer')
      ?.refresh?.();
  });
}
</script>

<template>
  <AuthenticationLogin
    ref="loginRef"
    :form-schema="formSchema"
    :loading="authStore.loginLoading"
    :show-code-login="false"
    :show-forget-password="false"
    :show-qrcode-login="false"
    :show-register="false"
    :show-third-party-login="false"
    @submit="onSubmit"
  />
</template>
