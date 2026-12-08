<script lang="ts" setup>
import type { SystemMenuApi } from '#/api/system/menu';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, Empty, Popconfirm, Spin, Tag } from 'antdv-next';
import dayjs from 'dayjs';

import { getMenuTrash, purgeMenu, restoreMenu } from '#/api/system/menu';
import { $t } from '#/locales';
import { message } from '#/utils/message';

const emit = defineEmits<{ success: [] }>();

const items = ref<SystemMenuApi.MenuTrashItem[]>([]);
const loading = ref(false);

const [Drawer, drawerApi] = useVbenDrawer({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    await load();
  },
});

/**
 * 拉取回收站列表，按删除时间倒序。
 */
async function load() {
  loading.value = true;
  try {
    items.value = await getMenuTrash();
  } finally {
    loading.value = false;
  }
}

/**
 * 恢复整棵菜单子树，成功后通知列表刷新。
 *
 * @param item 回收站记录
 */
async function onRestore(item: SystemMenuApi.MenuTrashItem) {
  await restoreMenu(item.id);
  message.success($t('system.menu.trashRestoreSuccess', [item.rootName]));
  emit('success');
  await load();
}

/**
 * 彻底删除回收站记录，不可恢复。
 *
 * @param item 回收站记录
 */
async function onPurge(item: SystemMenuApi.MenuTrashItem) {
  await purgeMenu(item.id);
  message.success($t('system.menu.trashPurgeSuccess', [item.rootName]));
  await load();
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
  <Drawer
    :footer="false"
    :title="$t('system.menu.trashTitle')"
    class="w-[640px] max-w-[94vw]"
  >
    <div class="p-4">
      <Spin :spinning="loading">
        <Empty
          v-if="items.length === 0"
          :description="$t('system.menu.trashEmpty')"
        />
        <ul v-else class="flex flex-col gap-3">
          <li
            v-for="item in items"
            :key="item.id"
            class="rounded-lg border border-border p-3"
          >
            <div class="flex items-center justify-between">
              <div class="flex min-w-0 items-center gap-2">
                <span class="truncate text-sm font-medium">
                  {{ item.rootName }}
                </span>
                <Tag color="processing">
                  {{ $t('system.menu.trashMenuCount', [item.menuCount]) }}
                </Tag>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <Button
                  v-access:code="'System:Menu:Delete'"
                  size="small"
                  type="link"
                  @click="onRestore(item)"
                >
                  {{ $t('system.menu.trashRestore') }}
                </Button>
                <Popconfirm
                  :title="$t('system.menu.trashPurgeConfirm', [item.rootName])"
                  @confirm="onPurge(item)"
                >
                  <Button
                    v-access:code="'System:Menu:Delete'"
                    danger
                    size="small"
                    type="link"
                  >
                    {{ $t('system.menu.trashPurge') }}
                  </Button>
                </Popconfirm>
              </div>
            </div>
            <div class="mt-2 text-xs text-muted-foreground">
              {{ formatTime(item.createTime) }} ·
              {{ $t('system.menu.trashOperator', [item.operatorName || '-']) }}
            </div>
          </li>
        </ul>
      </Spin>
    </div>
  </Drawer>
</template>
