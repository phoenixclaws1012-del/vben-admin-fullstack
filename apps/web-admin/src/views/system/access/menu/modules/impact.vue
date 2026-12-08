<script lang="ts" setup>
import type { SystemMenuApi } from '#/api/system/menu';

import { computed, ref } from 'vue';

import { useVbenDrawer, VbenDescriptions } from '@vben/common-ui';

import { Alert, Empty, Spin, Tag } from 'antdv-next';

import { getMenuImpact } from '#/api/system/menu';
import { $t } from '#/locales';

const impact = ref<SystemMenuApi.SystemMenuImpact>();
const loading = ref(false);

const title = computed(() => {
  const name = impact.value?.menu.meta?.title ?? impact.value?.menu.name;
  return name
    ? `${$t('system.menu.impactTitle')} · ${$t(name)}`
    : $t('system.menu.impactTitle');
});

const items = computed(() => {
  const data = impact.value;
  if (!data) return [];
  return [
    {
      label: $t('system.menu.impactMenu'),
      content: $t(data.menu.meta?.title ?? data.menu.name),
    },
    {
      label: $t('system.menu.impactAuthCode'),
      content: data.menu.authCode || $t('system.menu.impactNone'),
    },
    {
      label: $t('system.menu.impactRoleCount'),
      content: String(data.roles.length),
    },
    {
      label: $t('system.menu.impactUserCount'),
      content: String(data.userCount),
    },
    {
      label: $t('system.menu.impactDescendantCount'),
      content: String(data.descendants.length),
    },
  ];
});

const [Drawer, drawerApi] = useVbenDrawer<SystemMenuApi.SystemMenu>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const row = drawerApi.getData();
    if (!row) return;
    loading.value = true;
    try {
      impact.value = await getMenuImpact(row.id);
    } finally {
      loading.value = false;
    }
  },
});

defineExpose({ drawerApi });
</script>

<template>
  <Drawer :footer="false" :title="title" class="w-[640px] max-w-[94vw]">
    <div class="p-4">
      <Spin :spinning="loading">
        <template v-if="impact">
          <Alert
            :message="$t('system.menu.impactTip')"
            show-icon
            type="warning"
          />
          <VbenDescriptions bordered class="mt-4" :column="1" :items="items" />

          <div class="mt-6 flex items-center justify-between">
            <span class="text-sm font-medium">
              {{ $t('system.menu.impactRoles') }}
            </span>
            <span class="text-xs text-muted-foreground">
              {{ $t('system.menu.impactRoleCount') }}：{{ impact.roles.length }}
            </span>
          </div>

          <Empty
            v-if="impact.roles.length === 0"
            :description="$t('system.menu.impactEmptyRoles')"
          />
          <ul v-else class="mt-2 flex flex-col gap-2">
            <li
              v-for="role in impact.roles"
              :key="role.id"
              class="flex items-center justify-between rounded-lg border border-border p-3"
            >
              <div class="flex min-w-0 items-center gap-2">
                <span class="truncate text-sm font-medium">{{
                  role.name
                }}</span>
                <span class="truncate text-xs text-muted-foreground">
                  {{ role.code }}
                </span>
                <Tag v-if="role.status !== 1" color="default">
                  {{ $t('common.disabled') }}
                </Tag>
              </div>
              <div class="flex shrink-0 items-center gap-2 text-xs">
                <Tag
                  :color="role.reason === 'super' ? 'warning' : 'processing'"
                >
                  {{
                    role.reason === 'super'
                      ? $t('system.menu.impactReasonSuper')
                      : $t('system.menu.impactReasonExplicit')
                  }}
                </Tag>
                <span class="text-muted-foreground">
                  {{ $t('system.menu.impactMemberCount') }}：{{
                    role.memberCount
                  }}
                </span>
              </div>
            </li>
          </ul>

          <div class="mt-6">
            <span class="text-sm font-medium">
              {{ $t('system.menu.impactPermissions') }}
            </span>
            <div class="mt-2 flex flex-wrap gap-1">
              <Tag v-for="code in impact.permissionCodes" :key="code">
                {{ code }}
              </Tag>
              <span
                v-if="impact.permissionCodes.length === 0"
                class="text-xs text-muted-foreground"
              >
                {{ $t('system.menu.impactNone') }}
              </span>
            </div>
          </div>
        </template>
      </Spin>
    </div>
  </Drawer>
</template>
