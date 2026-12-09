<script lang="ts" setup>
import type { SystemMonitorApi } from '#/api';

import { computed, onMounted, onUnmounted, ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Button, Card, Table, Tag } from 'antdv-next';

import { getMonitorHistory, getServerMonitor } from '#/api';
import { $t } from '#/locales';
import { message } from '#/utils/message';

const REFRESH_INTERVAL = 10_000;

const data = ref<null | SystemMonitorApi.ServerMonitor>(null);
const history = ref<SystemMonitorApi.MonitorSample[]>([]);
const loading = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;

const cpu = computed(() => data.value?.cpu);
const memory = computed(() => data.value?.memory);
const disk = computed(() => data.value?.disk);
const csvWorker = computed(() => data.value?.csvWorker);

async function load(silent = true) {
  if (!silent) loading.value = true;
  try {
    data.value = await getServerMonitor();
    history.value = await getMonitorHistory();
  } catch (error) {
    if (!silent) {
      message.error(
        (error as Error).message || $t('system.monitor.loadFailed'),
      );
    }
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  load(false);
  timer = setInterval(() => load(), REFRESH_INTERVAL);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

function formatBytes(value?: number) {
  if (!value || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[index]}`;
}

function formatDuration(seconds?: number) {
  if (!seconds || seconds <= 0) return '-';
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function percentOf(value?: number) {
  return Math.min(100, Math.max(0, value ?? 0));
}

const historyColumns = [
  {
    dataIndex: 'collectedAt',
    key: 'collectedAt',
    title: $t('system.monitor.collectedAt'),
    width: 170,
  },
  {
    dataIndex: 'cpuPercent',
    key: 'cpuPercent',
    title: $t('system.monitor.cpuPercent'),
    width: 90,
  },
  {
    dataIndex: 'memoryPercent',
    key: 'memoryPercent',
    title: $t('system.monitor.memoryPercent'),
    width: 90,
  },
  {
    dataIndex: 'diskPercent',
    key: 'diskPercent',
    title: $t('system.monitor.diskPercent'),
    width: 90,
  },
  {
    dataIndex: 'databaseLatencyMs',
    key: 'databaseLatencyMs',
    title: $t('system.monitor.databaseLatency'),
    width: 100,
  },
  {
    dataIndex: 'redisLatencyMs',
    key: 'redisLatencyMs',
    title: $t('system.monitor.redisLatency'),
    width: 110,
  },
];

function formatPercent(value?: number) {
  return `${(value ?? 0).toFixed(1)}%`;
}

function barColor(value?: number) {
  const percent = percentOf(value);
  if (percent >= 90) return 'bg-red-500';
  if (percent >= 75) return 'bg-amber-500';
  return 'bg-blue-500';
}
</script>

<template>
  <Page auto-content-height>
    <div class="flex h-full flex-col gap-4 overflow-auto p-4">
      <div class="flex items-center justify-between">
        <div>
          <div class="text-lg font-semibold">
            {{ $t('system.monitor.title') }}
          </div>
          <div class="text-xs text-foreground/60">
            {{ $t('system.monitor.autoRefreshHint', [10]) }}
            <span v-if="data">· {{ data.collectedAt }}</span>
          </div>
        </div>
        <Button :loading="loading" @click="load(false)">
          {{ $t('system.monitor.refresh') }}
        </Button>
      </div>

      <div class="grid gap-4 md:grid-cols-3">
        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-2 flex items-center justify-between">
            <span class="font-medium">{{ $t('system.monitor.cpu') }}</span>
            <span class="text-sm text-foreground/60">
              {{ cpu?.cores ?? 0 }} {{ $t('system.monitor.cores') }}
            </span>
          </div>
          <div class="mb-1 text-2xl font-semibold">
            {{ percentOf(cpu?.usagePercent).toFixed(1) }}%
          </div>
          <div class="h-2 w-full overflow-hidden rounded bg-foreground/10">
            <div
              class="h-full rounded"
              :class="barColor(cpu?.usagePercent)"
              :style="{ width: `${percentOf(cpu?.usagePercent)}%` }"
            ></div>
          </div>
          <div class="mt-3 text-xs text-foreground/60">
            {{ $t('system.monitor.load') }}: {{ cpu?.load1 ?? 0 }} /
            {{ cpu?.load5 ?? 0 }} / {{ cpu?.load15 ?? 0 }}
          </div>
          <div
            class="mt-1 truncate text-xs text-foreground/60"
            :title="cpu?.model"
          >
            {{ cpu?.model }}
          </div>
          <div class="mt-1 text-xs text-foreground/60">
            {{ $t('system.monitor.processCpu') }}:
            {{ percentOf(cpu?.processPercent).toFixed(1) }}%
          </div>
        </Card>

        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-2 flex items-center justify-between">
            <span class="font-medium">{{ $t('system.monitor.memory') }}</span>
            <span class="text-sm text-foreground/60">
              {{ formatBytes(memory?.total) }}
            </span>
          </div>
          <div class="mb-1 text-2xl font-semibold">
            {{ percentOf(memory?.usagePercent).toFixed(1) }}%
          </div>
          <div class="h-2 w-full overflow-hidden rounded bg-foreground/10">
            <div
              class="h-full rounded"
              :class="barColor(memory?.usagePercent)"
              :style="{ width: `${percentOf(memory?.usagePercent)}%` }"
            ></div>
          </div>
          <div class="mt-3 text-xs text-foreground/60">
            {{ $t('system.monitor.used') }}: {{ formatBytes(memory?.used) }} ·
            {{ $t('system.monitor.free') }}:
            {{ formatBytes(memory?.free) }}
          </div>
          <div class="mt-1 text-xs text-foreground/60">
            RSS: {{ formatBytes(memory?.processRss) }} · Heap:
            {{ formatBytes(memory?.heapUsed) }} /
            {{ formatBytes(memory?.heapTotal) }}
          </div>
        </Card>

        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-2 flex items-center justify-between">
            <span class="font-medium">{{ $t('system.monitor.disk') }}</span>
            <span class="text-sm text-foreground/60">{{
              disk?.path ?? '/'
            }}</span>
          </div>
          <div class="mb-1 text-2xl font-semibold">
            {{ percentOf(disk?.usagePercent).toFixed(1) }}%
          </div>
          <div class="h-2 w-full overflow-hidden rounded bg-foreground/10">
            <div
              class="h-full rounded"
              :class="barColor(disk?.usagePercent)"
              :style="{ width: `${percentOf(disk?.usagePercent)}%` }"
            ></div>
          </div>
          <div class="mt-3 text-xs text-foreground/60">
            {{ $t('system.monitor.used') }}: {{ formatBytes(disk?.used) }} ·
            {{ $t('system.monitor.free') }}: {{ formatBytes(disk?.free) }}
          </div>
        </Card>
      </div>

      <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-3 font-medium">{{ $t('system.monitor.node') }}</div>
          <dl class="space-y-2 text-sm">
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.nodeVersion') }}
              </dt>
              <dd>{{ data?.node.version ?? '-' }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.platform') }}
              </dt>
              <dd>{{ data?.node.platform }} / {{ data?.node.arch }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">PID</dt>
              <dd>{{ data?.node.pid ?? '-' }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.processUptime') }}
              </dt>
              <dd>{{ formatDuration(data?.node.processUptime) }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.systemUptime') }}
              </dt>
              <dd>{{ formatDuration(data?.node.uptime) }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">{{ $t('system.monitor.env') }}</dt>
              <dd>{{ data?.node.env ?? '-' }}</dd>
            </div>
          </dl>
        </Card>

        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-3 flex items-center justify-between">
            <span class="font-medium">
              {{ $t('system.monitor.csvWorker') }}
            </span>
            <Tag :color="csvWorker?.enabled ? 'green' : 'default'">
              {{
                csvWorker?.enabled
                  ? $t('system.monitor.enabled')
                  : $t('system.monitor.disabled')
              }}
            </Tag>
          </div>
          <dl class="space-y-2 text-sm">
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.poolSize') }}
              </dt>
              <dd>{{ csvWorker?.poolSize ?? 0 }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.active') }} /
                {{ $t('system.monitor.idle') }}
              </dt>
              <dd>{{ csvWorker?.active ?? 0 }} / {{ csvWorker?.idle ?? 0 }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.queued') }}
              </dt>
              <dd>{{ csvWorker?.queued ?? 0 }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.completed') }}
              </dt>
              <dd>{{ csvWorker?.completed ?? 0 }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.failed') }} /
                {{ $t('system.monitor.timedOut') }}
              </dt>
              <dd>
                {{ csvWorker?.failed ?? 0 }} / {{ csvWorker?.timedOut ?? 0 }}
              </dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.fallback') }}
              </dt>
              <dd>{{ csvWorker?.fallback ?? 0 }}</dd>
            </div>
          </dl>
        </Card>

        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-3 flex items-center justify-between">
            <span class="font-medium">{{ $t('system.monitor.database') }}</span>
            <Tag :color="data?.database.connected ? 'green' : 'red'">
              {{
                data?.database.connected
                  ? $t('system.monitor.connected')
                  : $t('system.monitor.disconnected')
              }}
            </Tag>
          </div>
          <dl class="space-y-2 text-sm">
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.latency') }}
              </dt>
              <dd>{{ data?.database.latencyMs ?? 0 }} ms</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.connections') }}
              </dt>
              <dd>{{ data?.database.connections ?? 0 }}</dd>
            </div>
          </dl>
          <div
            v-if="data?.database.error"
            class="mt-3 break-all text-xs text-red-500"
          >
            {{ data.database.error }}
          </div>
        </Card>

        <Card class="h-full" :styles="{ body: { padding: '16px' } }">
          <div class="mb-3 flex items-center justify-between">
            <span class="font-medium">{{ $t('system.monitor.redis') }}</span>
            <Tag :color="data?.redis.connected ? 'green' : 'red'">
              {{
                data?.redis.connected
                  ? $t('system.monitor.connected')
                  : $t('system.monitor.disconnected')
              }}
            </Tag>
          </div>
          <dl class="space-y-2 text-sm">
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.version') }}
              </dt>
              <dd>{{ data?.redis.version ?? '-' }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.latency') }}
              </dt>
              <dd>{{ data?.redis.latencyMs ?? 0 }} ms</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.memory') }}
              </dt>
              <dd>{{ data?.redis.usedMemory ?? '-' }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.keys') }}
              </dt>
              <dd>{{ data?.redis.keys ?? 0 }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.clients') }}
              </dt>
              <dd>{{ data?.redis.clients ?? 0 }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-foreground/60">
                {{ $t('system.monitor.hitRate') }}
              </dt>
              <dd>{{ (data?.redis.hitRate ?? 0).toFixed(1) }}%</dd>
            </div>
          </dl>
          <div
            v-if="data?.redis.error"
            class="mt-3 break-all text-xs text-red-500"
          >
            {{ data.redis.error }}
          </div>
        </Card>
      </div>

      <Card :styles="{ body: { padding: '16px' } }">
        <div class="mb-3 flex items-center justify-between gap-3">
          <div>
            <div class="font-medium">{{ $t('system.monitor.history') }}</div>
            <div class="text-xs text-foreground/60">
              {{ $t('system.monitor.historyHint') }}
            </div>
          </div>
          <Tag>{{ $t('system.monitor.historyCount', [history.length]) }}</Tag>
        </div>
        <Table
          :columns="historyColumns"
          :data-source="history"
          :pagination="false"
          :scroll="{ x: 750, y: 260 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'collectedAt'">
              {{ record.collectedAt }}
            </template>
            <template v-else-if="column.key === 'cpuPercent'">
              {{ formatPercent(record.cpuPercent) }}
            </template>
            <template v-else-if="column.key === 'memoryPercent'">
              {{ formatPercent(record.memoryPercent) }}
            </template>
            <template v-else-if="column.key === 'diskPercent'">
              {{ formatPercent(record.diskPercent) }}
            </template>
            <template v-else-if="column.key === 'databaseLatencyMs'">
              {{ record.databaseLatencyMs }} ms
            </template>
            <template v-else-if="column.key === 'redisLatencyMs'">
              {{ record.redisLatencyMs }} ms
            </template>
          </template>
        </Table>
      </Card>
    </div>
  </Page>
</template>
