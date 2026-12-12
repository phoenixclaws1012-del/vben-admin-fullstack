<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { Plus, Search } from '@vben/icons';

import { Input, Tooltip } from 'antdv-next';

/**
 * 会话列表。
 *
 * 桌面端固定 280px 侧栏；`xl` 以下收进左侧抽屉，由头部图标按钮唤起。
 * 列表按「今天 / 昨天 / 更早」分组；本地搜索只过滤标题与 Agent 名。
 * 会话重命名 / 删除暂无接口，hover 只做视觉反馈，不放操作入口。
 */
const props = defineProps<{
  activeId?: string;
  loading?: boolean;
  mobileOpen: boolean;
  sessions: AgentApi.Session[];
}>();

const emit = defineEmits<{
  close: [];
  create: [];
  select: [session: AgentApi.Session];
}>();

const keyword = ref('');

const filtered = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  if (!text) return props.sessions;
  return props.sessions.filter((item) =>
    [item.title, item.agentName ?? '', item.agentKey]
      .join(' ')
      .toLowerCase()
      .includes(text),
  );
});

interface SessionGroup {
  label: string;
  items: AgentApi.Session[];
}

function parseDate(value?: null | string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function groupOf(value?: null | string): string {
  const date = parseDate(value);
  if (!date) return '更早';
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  const key = dayKey(date);
  if (key === today) return '今天';
  if (key === yesterday) return '昨天';
  return '更早';
}

const groups = computed<SessionGroup[]>(() => {
  const order = ['今天', '昨天', '更早'];
  const buckets = new Map<string, AgentApi.Session[]>();
  for (const item of filtered.value) {
    const label = groupOf(item.lastActiveAt || item.createTime);
    const list = buckets.get(label) ?? [];
    list.push(item);
    buckets.set(label, list);
  }
  return order
    .filter((label) => buckets.has(label))
    .map((label) => ({ label, items: buckets.get(label) ?? [] }));
});

function formatTime(value?: null | string): string {
  const date = parseDate(value);
  if (!date) return '';
  const hour = `${date.getHours()}`.padStart(2, '0');
  const minute = `${date.getMinutes()}`.padStart(2, '0');
  if (groupOf(value) === '今天') return `${hour}:${minute}`;
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${month}-${day} ${hour}:${minute}`;
}

function choose(session: AgentApi.Session) {
  emit('select', session);
  emit('close');
}
</script>

<template>
  <!-- 桌面端侧栏：xl 及以上常驻 -->
  <aside
    class="hidden w-[280px] shrink-0 flex-col border-r border-border bg-card xl:flex"
  >
    <div class="flex items-center justify-between px-4 py-3">
      <h3 class="text-sm font-medium text-foreground">会话</h3>
      <Tooltip title="新建会话">
        <button
          class="flex size-8 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted"
          type="button"
          aria-label="新建会话"
          @click="emit('create')"
        >
          <Plus class="size-4" />
        </button>
      </Tooltip>
    </div>

    <div class="px-3 pb-2">
      <Input v-model:value="keyword" allow-clear placeholder="搜索会话">
        <template #prefix>
          <Search class="size-4 text-muted-foreground" />
        </template>
      </Input>
    </div>

    <div class="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
      <p
        v-if="loading"
        class="px-3 py-6 text-center text-xs text-muted-foreground"
      >
        正在加载会话…
      </p>
      <template v-else-if="groups.length">
        <section v-for="group in groups" :key="group.label">
          <p
            class="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground first:pt-0"
          >
            {{ group.label }}
          </p>
          <button
            v-for="item in group.items"
            :key="item.id"
            class="relative w-full rounded-lg px-3 py-2.5 text-left transition-colors"
            :class="
              item.id === activeId
                ? 'bg-primary/10 text-primary'
                : 'text-foreground hover:bg-muted'
            "
            type="button"
            @click="choose(item)"
          >
            <span
              v-if="item.id === activeId"
              class="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary"
            ></span>
            <span class="block truncate text-sm">
              {{ item.title || '未命名会话' }}
            </span>
            <span
              class="mt-0.5 flex items-center justify-between gap-2 text-xs"
              :class="
                item.id === activeId
                  ? 'text-primary/80'
                  : 'text-muted-foreground'
              "
            >
              <span class="truncate">{{
                item.agentName || item.agentKey
              }}</span>
              <span class="shrink-0">{{
                formatTime(item.lastActiveAt || item.createTime)
              }}</span>
            </span>
          </button>
        </section>
      </template>
      <p v-else class="px-3 py-6 text-center text-xs text-muted-foreground">
        还没有会话
      </p>
    </div>
  </aside>

  <!-- 移动端抽屉：xl 以下，头部按钮唤起 -->
  <Transition name="session-drawer">
    <div v-if="mobileOpen" class="fixed inset-0 z-40 xl:hidden">
      <div class="absolute inset-0 bg-overlay" @click="emit('close')"></div>
      <aside
        class="absolute left-0 top-0 flex h-full w-[280px] flex-col border-r border-border bg-card"
      >
        <div class="flex items-center justify-between px-4 py-3">
          <h3 class="text-sm font-medium text-foreground">会话</h3>
          <Tooltip title="新建会话">
            <button
              class="flex size-8 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted"
              type="button"
              aria-label="新建会话"
              @click="
                emit('create');
                emit('close');
              "
            >
              <Plus class="size-4" />
            </button>
          </Tooltip>
        </div>

        <div class="px-3 pb-2">
          <Input v-model:value="keyword" allow-clear placeholder="搜索会话">
            <template #prefix>
              <Search class="size-4 text-muted-foreground" />
            </template>
          </Input>
        </div>

        <div class="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
          <p
            v-if="loading"
            class="px-3 py-6 text-center text-xs text-muted-foreground"
          >
            正在加载会话…
          </p>
          <template v-else-if="groups.length">
            <section v-for="group in groups" :key="group.label">
              <p
                class="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground first:pt-0"
              >
                {{ group.label }}
              </p>
              <button
                v-for="item in group.items"
                :key="item.id"
                class="relative w-full rounded-lg px-3 py-2.5 text-left transition-colors"
                :class="
                  item.id === activeId
                    ? 'bg-primary/10 text-primary'
                    : 'text-foreground hover:bg-muted'
                "
                type="button"
                @click="choose(item)"
              >
                <span
                  v-if="item.id === activeId"
                  class="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary"
                ></span>
                <span class="block truncate text-sm">
                  {{ item.title || '未命名会话' }}
                </span>
                <span
                  class="mt-0.5 flex items-center justify-between gap-2 text-xs"
                  :class="
                    item.id === activeId
                      ? 'text-primary/80'
                      : 'text-muted-foreground'
                  "
                >
                  <span class="truncate">{{
                    item.agentName || item.agentKey
                  }}</span>
                  <span class="shrink-0">{{
                    formatTime(item.lastActiveAt || item.createTime)
                  }}</span>
                </span>
              </button>
            </section>
          </template>
          <p v-else class="px-3 py-6 text-center text-xs text-muted-foreground">
            还没有会话
          </p>
        </div>
      </aside>
    </div>
  </Transition>
</template>

<style scoped>
.session-drawer-enter-active,
.session-drawer-leave-active {
  transition: opacity 0.2s ease;
}

.session-drawer-enter-active > aside,
.session-drawer-leave-active > aside {
  transition: transform 0.2s ease;
}

.session-drawer-enter-from,
.session-drawer-leave-to {
  opacity: 0;
}

.session-drawer-enter-from > aside,
.session-drawer-leave-to > aside {
  transform: translateX(-100%);
}
</style>
