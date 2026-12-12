<script lang="ts" setup>
import type { WorkbenchQuickNavItem } from '@vben/common-ui';
import type { DashboardMine } from '@vben/contracts';
import type { MenuRecordRaw } from '@vben/types';

import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { WorkbenchHeader, WorkbenchQuickNav } from '@vben/common-ui';
import { VbenTiptapPreview } from '@vben/plugins/tiptap';
import { useAccessStore, useUserStore } from '@vben/stores';

import { Button, Card, Empty, Modal, Tag } from 'antdv-next';

import { getDashboardMine, markNoticeRead } from '#/api';
import { $t } from '#/locales';
import { message } from '#/utils/message';
import { useUploadUrl } from '#/utils/upload-url';

import AnalyticsTrend from '../analytics/analytics-trend.vue';

/** 快捷入口配色，按顺序循环使用 */
const NAV_COLORS = [
  '#1fdaca',
  '#bf0c2c',
  '#e18525',
  '#3fb27f',
  '#4daf1b',
  '#00d8ff',
];

const accessStore = useAccessStore();
const userStore = useUserStore();
const router = useRouter();

const data = ref<DashboardMine | null>(null);
const loading = ref(false);
const noticeOpen = ref(false);
const activeNotice = ref<DashboardMine['notices'][number] | null>(null);
const { signHtml } = useUploadUrl();
/** 公告正文里可能内嵌 /uploads 图片，渲染前补 token */
const noticeHtml = computed(() => signHtml(activeNotice.value?.content ?? ''));

const userInfo = computed(() => userStore.userInfo);
const displayName = computed(
  () => userInfo.value?.realName || userInfo.value?.username || '访客',
);

/** 按当前时段生成问候语 */
const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
});

/** 快捷入口只取当前角色可访问的叶子菜单 */
const quickNavItems = computed<WorkbenchQuickNavItem[]>(() => {
  const items: WorkbenchQuickNavItem[] = [];
  const currentPath = router.currentRoute.value.path;

  const walk = (menus: MenuRecordRaw[]) => {
    for (const menu of menus) {
      if (items.length >= 6) return;
      if (menu.children && menu.children.length > 0) {
        walk(menu.children);
        continue;
      }
      if (
        !menu.name ||
        !menu.path ||
        menu.path === currentPath ||
        menu.path.startsWith('http')
      ) {
        continue;
      }
      items.push({
        color: NAV_COLORS[items.length % NAV_COLORS.length],
        icon: menu.icon ?? 'lucide:circle',
        title: $t(menu.name),
        url: menu.path,
      });
      if (items.length >= 6) return;
    }
  };

  walk(accessStore.accessMenus);
  return items;
});

/** 加载工作台数据 */
async function load() {
  loading.value = true;
  try {
    data.value = await getDashboardMine();
  } catch (error) {
    message.error((error as Error).message || '工作台数据加载失败');
  } finally {
    loading.value = false;
  }
}

/** 打开公告详情 */
function openNotice(notice: DashboardMine['notices'][number]) {
  activeNotice.value = notice;
  noticeOpen.value = true;
}

/** 标记当前公告已读并刷新 */
async function markActiveRead() {
  if (!activeNotice.value) return;
  await markNoticeRead(activeNotice.value.id);
  message.success('已标记为已读');
  noticeOpen.value = false;
  await load();
}

/** 跳转到快捷入口 */
function navTo(item: WorkbenchQuickNavItem) {
  if (item.url) router.push(item.url);
}

onMounted(load);
</script>

<template>
  <div class="p-5">
    <WorkbenchHeader :avatar="userInfo?.avatar">
      <template #title>{{ greeting }}，{{ displayName }}</template>
      <template #description>
        今日登录 {{ data?.kpi.loginsToday ?? 0 }} 次 · 今日操作
        {{ data?.kpi.operationsToday ?? 0 }} 条 · 统计截至
        {{ data?.collectedAt?.slice(11, 16) ?? '-' }}
      </template>
      <template #actions>
        <div class="mr-2 flex items-center gap-8">
          <div class="flex flex-col justify-center text-right">
            <span class="text-foreground/60">未读公告</span>
            <span class="text-2xl">{{ data?.kpi.unreadNotices ?? 0 }}</span>
          </div>
          <div class="flex flex-col justify-center text-right">
            <span class="text-foreground/60">我的会话</span>
            <span class="text-2xl">{{ data?.kpi.sessions ?? 0 }}</span>
          </div>
          <Button :loading="loading" size="small" @click="load">刷新</Button>
        </div>
      </template>
    </WorkbenchHeader>

    <div class="mt-5 grid items-start gap-4 lg:grid-cols-3">
      <Card class="lg:col-span-2" title="最近登录">
        <Empty v-if="!data?.recentLogins.length" description="暂无记录" />
        <ul v-else class="w-full" role="list">
          <li
            v-for="item in data.recentLogins"
            :key="item.id"
            class="flex items-center justify-between gap-4 border-b border-border py-3 last:border-b-0"
          >
            <div class="min-w-0">
              <p class="text-sm font-medium">{{ item.loginTime }}</p>
              <p class="mt-0.5 truncate text-xs text-foreground/60">
                {{ item.ip || '未知 IP' }} ·
                {{ item.browser || '未知浏览器' }} ·
                {{ item.os || '未知系统' }}
              </p>
            </div>
            <Tag :color="item.status === 1 ? 'success' : 'error'">
              {{ item.status === 1 ? '成功' : '失败' }}
            </Tag>
          </li>
        </ul>
      </Card>

      <div class="flex flex-col gap-4">
        <WorkbenchQuickNav
          :items="quickNavItems"
          title="快捷入口"
          @click="navTo"
        />

        <Card class="flex-1" title="未读公告">
          <Empty v-if="!data?.notices.length" description="暂无未读公告" />
          <ul v-else class="w-full" role="list">
            <li
              v-for="item in data.notices"
              :key="item.id"
              class="cursor-pointer border-b border-border py-3 last:border-b-0"
              @click="openNotice(item)"
            >
              <div class="flex items-center justify-between gap-3">
                <p class="truncate text-sm font-medium">{{ item.title }}</p>
                <Tag :color="item.type === 1 ? 'blue' : 'orange'">
                  {{ item.type === 1 ? '通知' : '公告' }}
                </Tag>
              </div>
              <p class="mt-1 truncate text-xs text-foreground/60">
                {{ item.publishedAt }}
              </p>
            </li>
          </ul>
        </Card>
      </div>
    </div>

    <Card class="mt-4" title="我的近 14 天登录与操作趋势">
      <AnalyticsTrend :items="data?.trend ?? []" />
    </Card>

    <Modal
      v-model:open="noticeOpen"
      :footer="null"
      :title="activeNotice?.title"
      width="560px"
    >
      <div class="max-h-96 overflow-y-auto leading-7">
        <VbenTiptapPreview :content="noticeHtml" :min-height="80" />
      </div>
      <div class="mt-4 flex justify-end gap-2">
        <Button @click="noticeOpen = false">关闭</Button>
        <Button type="primary" @click="markActiveRead">标记已读</Button>
      </div>
    </Modal>
  </div>
</template>
