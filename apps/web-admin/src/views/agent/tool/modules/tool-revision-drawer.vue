<script lang="ts" setup>
import type { AgentToolRevision } from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Button, Empty, Modal, Skeleton, Tag } from 'antdv-next';

import { getToolRevisions, rollbackTool } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { DRAWER_WIDTH } from '../../shared/layout';

/**
 * 工具配置版本抽屉。
 *
 * 回滚不是删历史，而是复制旧快照生成新版本；因此列表始终保留完整链路。
 */
const emit = defineEmits<{ success: [] }>();

const loading = ref(false);
const failed = ref(false);
const errorMessage = ref('');
const rolling = ref(false);
const revisions = ref<AgentToolRevision[]>([]);
const tool = ref<AgentApi.Tool | null>(null);

const currentVersion = computed(() => tool.value?.version ?? 1);

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Tool>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    tool.value = data;
    await load(data.id);
  },
});

async function load(id: string) {
  revisions.value = [];
  failed.value = false;
  errorMessage.value = '';
  loading.value = true;
  try {
    revisions.value = await getToolRevisions(id);
  } catch (error) {
    failed.value = true;
    errorMessage.value = extractError(error);
  } finally {
    loading.value = false;
  }
}

async function onRollback(revision: AgentToolRevision) {
  const row = tool.value;
  if (!row || rolling.value) return;
  const confirmed = await confirmRollback(revision);
  if (!confirmed) return;
  rolling.value = true;
  try {
    await rollbackTool(row.id, {
      changeNote: `回滚到版本 v${revision.version}`,
      force: row.publishedReferenceCount > 0,
      version: revision.version,
    });
    message.success(`已回滚到 v${revision.version}，并生成新版本`);
    emit('success');
    await load(row.id);
    drawerApi.close();
  } catch (error) {
    if (!isHandledHttpError(error)) message.error('回滚失败，当前版本未变更');
  } finally {
    rolling.value = false;
  }
}

function confirmRollback(revision: AgentToolRevision): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      content: `将把说明、启停、负责人、风险等级和弃用状态恢复为 v${revision.version} 的快照，并生成一个新的版本。历史记录不会删除。`,
      okText: '确认回滚',
      onCancel: () => resolve(false),
      onOk: () => resolve(true),
      title: `回滚到 v${revision.version}`,
    });
  });
}

function actionLabel(action: string): string {
  if (action === 'seed') return '初始登记';
  if (action === 'rollback') return '回滚';
  return '修改';
}

function actionColor(action: string): string {
  if (action === 'rollback') return 'orange';
  if (action === 'seed') return 'default';
  return 'blue';
}

/** 从请求错误里取可读线索；拦截器已弹过全局提示，这里只做抽屉内展示 */
function extractError(error: unknown): string {
  const data =
    (error as { response?: { data?: Record<string, unknown> } })?.response
      ?.data ?? {};
  const message =
    typeof (data.error ?? data.message) === 'string'
      ? String(data.error ?? data.message)
      : '';
  return message || '版本记录加载失败，请稍后重试';
}

function show(row: AgentApi.Tool) {
  drawerApi.setData(row).open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :footer="false" :class="DRAWER_WIDTH.md" title="配置版本">
    <div class="flex flex-col gap-3">
      <p v-if="tool" class="text-sm text-muted-foreground">
        「{{ tool.name }}」当前为 v{{
          tool.version
        }}；回滚会生成新版本，不删除历史。
      </p>

      <Skeleton v-if="loading" active :paragraph="{ rows: 5 }" />
      <Alert v-else-if="failed" type="error" show-icon>
        <template #message>版本记录加载失败</template>
        <template #description>
          <div class="space-y-1 text-xs">
            <div v-if="errorMessage">{{ errorMessage }}</div>
            <div class="text-muted-foreground">
              可稍后重试；如持续出现，请携带线索联系管理员。
            </div>
          </div>
        </template>
      </Alert>
      <Empty v-else-if="!revisions.length" description="暂无版本记录" />

      <div v-else class="flex flex-col gap-2">
        <div
          v-for="item in revisions"
          :key="item.id"
          class="rounded-md border border-border bg-card px-3 py-2.5"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-medium">v{{ item.version }}</span>
                <Tag
                  :color="item.version === currentVersion ? 'green' : undefined"
                >
                  {{ item.version === currentVersion ? '当前' : '历史' }}
                </Tag>
                <Tag :color="actionColor(item.action)">
                  {{ actionLabel(item.action) }}
                </Tag>
                <Tag v-if="item.sourceVersion">
                  来自 v{{ item.sourceVersion }}
                </Tag>
              </div>
              <div class="mt-1 text-xs text-muted-foreground">
                {{ item.operatorName || '系统' }} · {{ item.createdAt }}
              </div>
              <div v-if="item.changeNote" class="mt-1 text-xs">
                {{ item.changeNote }}
              </div>
            </div>
            <Button
              v-if="item.version !== currentVersion"
              :loading="rolling"
              size="small"
              type="link"
              @click="onRollback(item)"
            >
              回滚
            </Button>
          </div>
        </div>
      </div>
    </div>
  </Drawer>
</template>
