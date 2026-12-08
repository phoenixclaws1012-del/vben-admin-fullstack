<script lang="ts" setup>
import type { SystemRoleApi } from '#/api/system/role';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Empty, Spin, Tag } from 'antdv-next';
import dayjs from 'dayjs';

import { getRoleScopeLogs } from '#/api/system/role';
import { $t } from '#/locales';

import { getDataScopeOptions } from '../data';

const role = ref<SystemRoleApi.SystemRole>();
const logs = ref<SystemRoleApi.RoleScopeLog[]>([]);
const loading = ref(false);

const title = computed(() =>
  role.value
    ? `${$t('system.role.scopeLogTitle')} · ${role.value.name}`
    : $t('system.role.scopeLogTitle'),
);

const scopeLabels = computed(() => {
  const map = new Map<number, string>();
  for (const item of getDataScopeOptions()) {
    map.set(Number(item.value), item.label);
  }
  return map;
});

const [Drawer, drawerApi] = useVbenDrawer<SystemRoleApi.SystemRole>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    role.value = drawerApi.getData();
    await load();
  },
});

/**
 * 拉取角色数据范围变更记录，按时间倒序。
 */
async function load() {
  if (!role.value) return;
  loading.value = true;
  try {
    logs.value = await getRoleScopeLogs(role.value.id);
  } finally {
    loading.value = false;
  }
}

/**
 * 展示数据范围名称，未知值回退到数字。
 *
 * @param scope 数据范围
 */
function showScope(scope: number) {
  return scopeLabels.value.get(Number(scope)) ?? String(scope);
}

/**
 * 统一时间格式。
 *
 * @param value ISO 字符串
 */
function formatTime(value: string) {
  return dayjs(value).format('YYYY-MM-DD HH:mm:ss');
}

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="title" class="w-[600px] max-w-[94vw]">
    <div class="p-4">
      <Spin :spinning="loading">
        <Empty
          v-if="logs.length === 0"
          :description="$t('system.role.scopeLogEmpty')"
        />
        <ul v-else class="flex flex-col gap-3">
          <li
            v-for="item in logs"
            :key="item.id"
            class="rounded-lg border border-border p-3"
          >
            <div
              class="flex items-center justify-between text-xs text-muted-foreground"
            >
              <span>{{ formatTime(item.createTime) }}</span>
              <span>
                {{
                  $t('system.role.scopeLogOperator', [item.operatorName || '-'])
                }}
              </span>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <Tag>{{ showScope(item.oldScope) }}</Tag>
              <span class="text-muted-foreground">→</span>
              <Tag color="processing">{{ showScope(item.newScope) }}</Tag>
              <span
                v-if="item.newDeptIds.length > 0"
                class="text-xs text-muted-foreground"
              >
                {{
                  $t('system.role.scopeLogDeptCount', [item.newDeptIds.length])
                }}
              </span>
            </div>
          </li>
        </ul>
      </Spin>
    </div>
  </Drawer>
</template>
