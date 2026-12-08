<script lang="ts" setup>
import type { DataNode } from 'antdv-next/dist/tree';

import type { Recordable } from '@vben/types';

import type { SystemRoleApi } from '#/api/system/role';

import { computed, nextTick, ref } from 'vue';

import { Tree, useVbenDrawer } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';

import { Spin, Tag } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';
import { getMenuList } from '#/api/system/menu';
import { createRole, updateRole } from '#/api/system/role';
import { $t } from '#/locales';

import { useFormSchema } from '../data';

const emits = defineEmits(['success']);

const formData = ref<SystemRoleApi.SystemRole>();

const [Form, formApi] = useVbenForm({
  schema: useFormSchema(),
  showDefaultActions: false,
});

const permissions = ref<DataNode[]>([]);
const loadingPermissions = ref(false);
const currentPermissionIds = ref<string[]>([]);

const id = ref();
const [Drawer, drawerApi] = useVbenDrawer<null | SystemRoleApi.SystemRole>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values = await formApi.getValues();
    drawerApi.lock();
    (id.value
      ? updateRole(id.value, values as SystemRoleApi.UpdateRoleInput)
      : createRole(values as SystemRoleApi.CreateRoleInput)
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

      if (permissions.value.length === 0) {
        await loadPermissions();
      }
      // 角色编码被用户引用，创建后不允许修改
      formApi.updateSchema([
        { componentProps: { disabled: !!data?.id }, fieldName: 'code' },
      ]);
      // Wait for Vue to flush DOM updates (form fields mounted)
      await nextTick();
      if (data) {
        formApi.setValues(data);
        currentPermissionIds.value = normalizePermissionIds(data.permissions);
      } else {
        currentPermissionIds.value = [];
      }
    }
  },
});

defineExpose({ drawerApi });

async function loadPermissions() {
  loadingPermissions.value = true;
  try {
    const res = await getMenuList();
    permissions.value = res as unknown as DataNode[];
  } finally {
    loadingPermissions.value = false;
  }
}

const getDrawerTitle = computed(() => {
  return formData.value?.id
    ? $t('common.edit', $t('system.role.name'))
    : $t('common.create', $t('system.role.name'));
});

function getNodeClass(node: Recordable<any>) {
  const classes: string[] = [];
  if (node.value?.type === 'button') {
    classes.push('inline-flex');
  }

  return classes.join(' ');
}

/** 把权限树的 modelValue 统一成字符串 ID 数组 */
function normalizePermissionIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return value === null || value === undefined || value === ''
      ? []
      : [String(value)];
  }
  return value.map((item) =>
    String(
      (item as Recordable<any>)?.id ?? (item as Recordable<any>)?.value ?? item,
    ),
  );
}

/** 权限 ID → 名称映射，用于变更预览 */
const permissionTitleMap = computed(() => {
  const map = new Map<string, string>();
  function walk(nodes: DataNode[]) {
    for (const node of nodes) {
      const record = node as Recordable<any>;
      map.set(
        String(record.id),
        String(record.meta?.title ?? record.name ?? ''),
      );
      if (Array.isArray(record.children)) walk(record.children);
    }
  }
  walk(permissions.value);
  return map;
});

/** 编辑角色时，对比保存前的权限，实时展示新增/移除项 */
const permissionDiff = computed(() => {
  const data = formData.value;
  if (!data?.id || data.code === 'super') return null;

  const initial = new Set(normalizePermissionIds(data.permissions));
  const current = new Set(currentPermissionIds.value);
  const toItem = (id: string) => ({
    id,
    title: permissionTitleMap.value.get(id) ?? id,
  });

  return {
    added: [...current]
      .filter((id) => !initial.has(id))
      .map((id) => toItem(id)),
    removed: [...initial]
      .filter((id) => !current.has(id))
      .map((id) => toItem(id)),
  };
});

function onPermissionChange(value: unknown, update?: (value: unknown) => void) {
  update?.(value);
  currentPermissionIds.value = normalizePermissionIds(value);
}
</script>
<template>
  <Drawer :title="getDrawerTitle">
    <Form>
      <template #permissions="slotProps">
        <Spin :spinning="loadingPermissions" :classes="{ root: 'w-full' }">
          <Tree
            :tree-data="permissions"
            multiple
            bordered
            :default-expanded-level="2"
            :get-node-class="getNodeClass"
            v-bind="slotProps.componentProps"
            @update:model-value="
              (value: unknown) =>
                onPermissionChange(
                  value,
                  slotProps.componentProps['onUpdate:modelValue'],
                )
            "
            value-field="id"
            label-field="meta.title"
            icon-field="meta.icon"
          >
            <template #node="{ value }">
              <IconifyIcon v-if="value.meta.icon" :icon="value.meta.icon" />
              {{ $t(value.meta.title) }}
            </template>
          </Tree>
          <div v-if="permissionDiff" class="mt-3 rounded-md border p-3 text-sm">
            <div class="mb-2 font-medium">
              {{ $t('system.role.permissionDiff') }}：
              <span class="text-green-600">+{{ permissionDiff.added.length }}</span>
              <span class="mx-1 text-muted-foreground">/</span>
              <span class="text-red-500">-{{ permissionDiff.removed.length }}</span>
            </div>
            <div
              v-if="permissionDiff.added.length > 0"
              class="mb-1 flex flex-wrap items-center gap-1"
            >
              <span class="text-muted-foreground">
                {{ $t('system.role.permissionAdded') }}：
              </span>
              <Tag
                v-for="item in permissionDiff.added"
                :key="item.id"
                color="success"
              >
                {{ $t(item.title) }}
              </Tag>
            </div>
            <div
              v-if="permissionDiff.removed.length > 0"
              class="flex flex-wrap items-center gap-1"
            >
              <span class="text-muted-foreground">
                {{ $t('system.role.permissionRemoved') }}：
              </span>
              <Tag
                v-for="item in permissionDiff.removed"
                :key="item.id"
                color="error"
              >
                {{ $t(item.title) }}
              </Tag>
            </div>
            <div
              v-if="
                permissionDiff.added.length === 0 &&
                permissionDiff.removed.length === 0
              "
              class="text-muted-foreground"
            >
              {{ $t('system.role.permissionNoChange') }}
            </div>
          </div>
        </Spin>
      </template>
    </Form>
  </Drawer>
</template>
<style lang="css" scoped>
:deep(.ant-tree-title) {
  .tree-actions {
    @apply ml-5 hidden;
  }
}

:deep(.ant-tree-title:hover) {
  .tree-actions {
    @apply ml-5 flex flex-auto justify-end;
  }
}
</style>
