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
      ...(import.meta.env.DEV ? { defaultValue: 'vben' } : {}),
      fieldName: 'username',
      label: $t('authentication.username'),
      rules: z.string().min(1, { message: $t('authentication.usernameTip') }),
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: $t('authentication.password'),
      },
      ...(import.meta.env.DEV ? { defaultValue: '123456' } : {}),
      fieldName: 'password',
      label: $t('authentication.password'),
      rules: z.string().min(1, { message: $t('authentication.passwordTip') }),
    },
    // 两种验证码互斥：后端开启图形验证码时只渲染图形验证码；否则只渲染前端滑块
    ...(captchaEnabled.value
      ? [
          {
            component: markRaw(CaptchaField),
            defaultValue: { code: '' },
            fieldName: 'captchaAnswer',
            // 组件挂载时会回填空的 code，默认 change 校验会让输入框一进页面就报红；
            // 验证码改为只在提交时校验。
            formFieldProps: { validateOn: [] },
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
      : [
          {
            component: markRaw(SliderCaptcha),
            fieldName: 'captcha',
            rules: z.boolean().refine((value) => value, {
              message: $t('authentication.verifyRequiredTip'),
            }),
          },
        ]),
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
    // 登录失败，只重置当前存在的那一个验证码组件
    const formApi = loginRef.value?.getFormApi();
    if (captchaEnabled.value) {
      // 刷新图形验证码（组件不存在时安全跳过）
      formApi
        ?.getFieldComponentRef<{ refresh: () => void }>('captchaAnswer')
        ?.refresh?.();
    } else {
      // 重置滑块状态（字段不存在时可选链安全跳过）
      formApi?.setFieldValue('captcha', false, false);
      formApi
        ?.getFieldComponentRef<InstanceType<typeof SliderCaptcha>>('captcha')
        ?.resume();
    }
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
