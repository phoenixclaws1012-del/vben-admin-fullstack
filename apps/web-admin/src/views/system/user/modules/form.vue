<script lang="ts" setup>
import type { SystemUserApi } from '#/api/system/user';

import { computed, nextTick, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { createUser, updateUser } from '#/api/system/user';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import { useFormSchema } from '../data';

const emits = defineEmits(['success']);

const formData = ref<SystemUserApi.SystemUser>();

const [Form, formApi] = useVbenForm({
  schema: useFormSchema(),
  showDefaultActions: false,
});

const id = ref();
const [Drawer, drawerApi] = useVbenDrawer<null | SystemUserApi.SystemUser>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values = await formApi.getValues();
    if (!id.value && !values.password) {
      message.warning($t('system.user.passwordRequired'));
      return;
    }
    drawerApi.lock();
    (id.value
      ? updateUser(id.value, normalizeUpdateValues(values))
      : createUser(normalizeCreateValues(values))
    )
      .then(() => {
        emits('success');
        drawerApi.close();
      })
      .catch(() => {
        drawerApi.unlock();
      });
  },

  async onOpenChange(isOpen) {
    if (isOpen) {
      const data = drawerApi.getData();
      formApi.reset();

      if (data) {
        formData.value = data;
        id.value = data.id;
      } else {
        formData.value = undefined;
        id.value = undefined;
      }

      // Wait for Vue to flush DOM updates (form fields mounted)
      await nextTick();
      if (data) {
        formApi.setValues(data);
      }
    }
  },
});

defineExpose({ drawerApi });

/**
 * 编辑时密码留空表示不修改，从提交参数中移除，避免后端按空密码校验。
 */
function normalizeUpdateValues(
  values: Record<string, any>,
): SystemUserApi.UpdateUserInput {
  const payload = { ...values } as SystemUserApi.UpdateUserInput;
  if (!payload.password) {
    delete payload.password;
  }
  return payload;
}

/**
 * 新建时密码由表单校验保证必填，直接提交。
 */
function normalizeCreateValues(
  values: Record<string, any>,
): SystemUserApi.CreateUserInput {
  return { ...values } as SystemUserApi.CreateUserInput;
}

const getDrawerTitle = computed(() => {
  return formData.value?.id
    ? $t('common.edit', $t('system.user.name'))
    : $t('common.create', $t('system.user.name'));
});
</script>
<template>
  <Drawer :title="getDrawerTitle">
    <Form />
  </Drawer>
</template>
