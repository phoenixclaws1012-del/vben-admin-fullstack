<script lang="ts" setup>
import type { SystemConfigApi } from '#/api';
import type { SystemUserApi } from '#/api/system/user';

import { computed, h, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Modal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { getPasswordPolicy, resetUserPassword } from '#/api';
import { $t } from '#/locales';
import { message } from '#/utils/message';

const emit = defineEmits<{
  success: [];
}>();

const user = ref<SystemUserApi.SystemUser>();
const policy = ref<SystemConfigApi.PasswordPolicyResult>();

const [Form, formApi] = useVbenForm({
  commonConfig: { labelWidth: 'auto' },
  schema: [
    {
      component: 'InputPassword',
      componentProps: {
        autocomplete: 'new-password',
        class: 'w-full',
      },
      fieldName: 'password',
      help: '',
      label: $t('system.user.resetPassword'),
    },
  ],
  showDefaultActions: false,
});

const getTitle = computed(() => {
  return $t('system.user.resetPasswordTitle', [user.value?.name ?? '']);
});

function getModeTip(mode: string) {
  if (mode === 'fixed') return $t('system.user.resetPasswordFixedTip');
  if (mode === 'random') return $t('system.user.initialPasswordTip');
  return $t('system.user.passwordPolicyManual');
}

function showGeneratedPassword(password: string) {
  Modal.success({
    content: h('div', [
      h('p', $t('system.user.resetPasswordGeneratedTip')),
      h('div', { class: 'mt-2 font-mono text-base' }, password),
    ]),
    title: $t('system.user.initialPassword'),
  });
}

const [ModalComponent, modalApi] = useVbenModal<SystemUserApi.SystemUser>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values = (await formApi.getValues()) as { password?: string };
    const password = values.password?.trim();
    if (!password && policy.value?.reset.mode === 'manual') {
      message.warning($t('system.user.passwordPolicyManual'));
      return;
    }
    if (!user.value) return;
    modalApi.lock();
    try {
      const result = await resetUserPassword(
        user.value.id,
        password || undefined,
      );
      modalApi.close();
      emit('success');
      if (result.initialPassword) {
        showGeneratedPassword(result.initialPassword);
      } else {
        message.success($t('system.user.resetPasswordSuccess'));
      }
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    user.value = data ?? undefined;
    formApi.reset();
    policy.value = await getPasswordPolicy().catch(() => undefined);
    const mode = policy.value?.reset.mode ?? 'manual';
    const tip = getModeTip(mode);
    formApi.updateSchema([
      {
        componentProps: {
          placeholder: $t('system.user.resetPasswordPlaceholder'),
        },
        fieldName: 'password',
        help: tip,
        rules: mode === 'manual' ? 'required' : undefined,
      },
    ]);
  },
});

defineExpose({ modalApi });
</script>

<template>
  <ModalComponent :title="getTitle">
    <Alert
      v-if="policy && policy.reset.mode !== 'manual'"
      class="mx-4 mb-3"
      :message="getModeTip(policy.reset.mode)"
      show-icon
      type="info"
    />
    <Form class="mx-4" />
  </ModalComponent>
</template>
