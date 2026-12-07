<script lang="ts" setup>
import type { CaptchaResult } from '#/api/core/auth';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import { Input } from 'antdv-next';

import { getCaptchaApi } from '#/api/core/auth';

interface CaptchaValue {
  code?: string;
  id?: string;
}

const props = defineProps<{ modelValue?: CaptchaValue }>();
const emit = defineEmits<{ 'update:modelValue': [CaptchaValue] }>();

const image = ref('');
const captchaId = ref('');
const code = ref(props.modelValue?.code ?? '');

/** 拉取一张新验证码，并清空输入 */
async function load() {
  const result: CaptchaResult = await getCaptchaApi();
  if (!result?.enabled) return;
  image.value = result.image ?? '';
  captchaId.value = result.id ?? '';
  code.value = '';
  emit('update:modelValue', { code: '', id: captchaId.value });
}

function onInput(value: string) {
  code.value = value;
  emit('update:modelValue', { code: value, id: captchaId.value });
}

onMounted(load);

defineExpose({ refresh: load });
</script>

<template>
  <div class="flex w-full items-center gap-2">
    <Input
      :placeholder="$t('authentication.captchaTip')"
      :value="code"
      @update:value="onInput"
    />
    <img
      :src="image"
      :title="$t('authentication.refreshCaptcha')"
      alt="captcha"
      class="h-9 w-[110px] shrink-0 cursor-pointer rounded border border-border bg-white"
      @click="load"
    />
  </div>
</template>
