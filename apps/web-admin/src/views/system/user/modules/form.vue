<script lang="ts" setup>
import type { SystemConfigApi } from '#/api';
import type { SystemUserApi } from '#/api/system/user';

import { computed, h, nextTick, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Modal } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { getPasswordPolicy } from '#/api';
import { createUser, getUserLeaderDepts, updateUser } from '#/api/system/user';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import { useFormSchema } from '../data';

const emits = defineEmits(['success']);

function getInitPasswordTip(mode: string) {
  return mode === 'fixed'
    ? $t('system.user.resetPasswordFixedTip')
    : $t('system.user.initialPasswordTip');
}

function getInitPasswordHelp(mode: string) {
  if (mode === 'fixed') return $t('system.user.resetPasswordFixedTip');
  if (mode === 'random') return $t('system.user.initialPasswordTip');
  return $t('system.user.passwordHelp');
}

const formData = ref<SystemUserApi.SystemUser>();
const policy = ref<SystemConfigApi.PasswordPolicyResult>();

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
    if (!id.value && !values.password && policy.value?.init.mode === 'manual') {
      message.warning($t('system.user.passwordPolicyManual'));
      return;
    }
    if (id.value) {
      const proceed = await confirmLeaderImpact(values);
      if (!proceed) return;
    }
    drawerApi.lock();
    (id.value
      ? updateUser(id.value, normalizeUpdateValues(values))
      : createUser(normalizeCreateValues(values))
    )
      .then((result) => {
        emits('success');
        drawerApi.close();
        const generated = (result as SystemUserApi.CreateUserResult)
          ?.initialPassword;
        if (generated) {
          Modal.success({
            content: h('div', [
              h('p', $t('system.user.initialPasswordTip')),
              h('div', { class: 'mt-2 font-mono text-base' }, generated),
            ]),
            title: $t('system.user.initialPassword'),
          });
        }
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

      policy.value = await getPasswordPolicy().catch(() => undefined);
      const mode = policy.value?.init.mode ?? 'manual';
      formApi.updateSchema([
        {
          fieldName: 'password',
          help: getInitPasswordHelp(mode),
        },
      ]);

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
 * 用户仍是部门负责人时，转部门或停用前提示影响。
 *
 * 负责人关系不会随转部门自动解除，停用后部门会显示「负责人已停用」，
 * 这里只做提示与确认，真正的更换在部门管理里完成。
 *
 * @param values 表单值
 * @returns 是否继续提交
 */
async function confirmLeaderImpact(
  values: Record<string, any>,
): Promise<boolean> {
  if (!id.value || !formData.value) return true;
  const deptChanged =
    (values.deptId ?? null) !== (formData.value.deptId ?? null);
  const willDisable =
    Number(values.status) === 0 && Number(formData.value.status) !== 0;
  if (!deptChanged && !willDisable) return true;

  const depts = await getUserLeaderDepts(id.value).catch(() => []);
  if (depts.length === 0) return true;
  const names = depts.map((dept) => dept.name).join('、');
  const content = willDisable
    ? $t('system.user.leaderImpactDisable', [names])
    : $t('system.user.leaderImpactDept', [names]);

  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      content,
      onCancel() {
        resolve(false);
      },
      onOk() {
        resolve(true);
      },
      title: $t('system.user.leaderImpactTitle'),
    });
  });
}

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
    <Alert
      v-if="!id && policy && policy.init.mode !== 'manual'"
      class="mx-4 mb-3"
      :message="getInitPasswordTip(policy.init.mode)"
      show-icon
      type="info"
    />
    <Form />
  </Drawer>
</template>
