<script lang="ts" setup>
import type { SystemDeptApi } from '#/api/system/dept';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Empty, Spin, Tag } from 'antdv-next';
import dayjs from 'dayjs';

import { getDeptLeaderLogs } from '#/api/system/dept';
import { $t } from '#/locales';

const dept = ref<SystemDeptApi.SystemDept>();
const logs = ref<SystemDeptApi.SystemDeptLeaderLog[]>([]);
const loading = ref(false);

const title = computed(() =>
  dept.value
    ? `${$t('system.dept.leaderLogTitle')} · ${dept.value.name}`
    : $t('system.dept.leaderLogTitle'),
);

const [Drawer, drawerApi] = useVbenDrawer<SystemDeptApi.SystemDept>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    dept.value = drawerApi.getData();
    await load();
  },
});

/**
 * 拉取该部门的负责人变更记录，按时间倒序。
 */
async function load() {
  if (!dept.value) return;
  loading.value = true;
  try {
    logs.value = await getDeptLeaderLogs(dept.value.id);
  } finally {
    loading.value = false;
  }
}

/**
 * 负责人姓名展示：为空时说明是未设置或解绑。
 *
 * @param name 姓名快照
 */
function showLeader(name: null | string | undefined) {
  return name || $t('system.dept.leaderEmpty');
}

/**
 * 统一时间格式，和后端日志保持一致。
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
          :description="$t('system.dept.leaderLogEmpty')"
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
                  $t('system.dept.leaderLogOperator', [
                    item.operatorName || '-',
                  ])
                }}
              </span>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <Tag v-if="item.oldLeaderId">
                {{ showLeader(item.oldLeaderName) }}
              </Tag>
              <Tag v-else color="default">
                {{ $t('system.dept.leaderEmpty') }}
              </Tag>
              <span class="text-muted-foreground">→</span>
              <Tag v-if="item.newLeaderId" color="processing">
                {{ showLeader(item.newLeaderName) }}
              </Tag>
              <Tag v-else color="default">
                {{ $t('system.dept.leaderEmpty') }}
              </Tag>
              <span
                v-if="!item.newLeaderId"
                class="text-xs text-muted-foreground"
              >
                {{ $t('system.dept.leaderLogUnbind') }}
              </span>
            </div>
          </li>
        </ul>
      </Spin>
    </div>
  </Drawer>
</template>
