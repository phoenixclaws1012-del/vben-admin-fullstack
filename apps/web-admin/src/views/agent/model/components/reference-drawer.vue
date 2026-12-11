<script lang="ts" setup>
import type { AgentModelReference } from '@vben/contracts';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Button, Empty, Skeleton, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getModelReferences } from '#/api/agent';

import { DRAWER_WIDTH } from '../../shared/layout';
import { DEFINITION_STATUS_META, unknownMeta } from '../../shared/status';

/**
 * 模型引用抽屉。
 *
 * 列出引用该模型（主模型或兜底模型）的全部 Agent 版本：Key、名称、版本、状态、
 * 主模型、兜底模型。加载中 Skeleton、失败 Alert + 重试、无引用 Empty，三种状态
 * 互斥，不出现空白抽屉；无引用时入口仍可打开空抽屉。
 */
const loading = ref(false);
const failed = ref(false);
const errorMessage = ref('');
const references = ref<AgentApi.ModelReference[]>([]);
const model = ref<AgentApi.Model | null>(null);
/** 删除 422 自动打开时直接带入的明细，命中后不再二次请求 */
const preset = ref<AgentApi.ModelReference[] | null>(null);

/** 状态文案与颜色统一走 shared/status.ts，未知状态降级中性样式 */
function statusMeta(status: AgentModelReference['status']) {
  return DEFINITION_STATUS_META[status] ?? unknownMeta(status);
}

const columns = [
  { field: 'key', minWidth: 120, title: 'Key' },
  { field: 'name', minWidth: 120, title: '名称' },
  { field: 'version', width: 80, title: '版本' },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 100 },
  { field: 'model', minWidth: 120, title: '主模型' },
  { field: 'fallbackModel', minWidth: 120, title: '兜底模型' },
];

const [Grid, gridApi] = useVbenVxeGrid<AgentApi.ModelReference>({
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => ({
          items: references.value,
          total: references.value.length,
        }),
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: false,
      export: false,
      refresh: false,
      search: false,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.ModelReference>,
});

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Model>({
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    model.value = data;
    failed.value = false;
    errorMessage.value = '';

    // 422 自动打开：复用响应明细，避免二次请求
    if (preset.value) {
      references.value = preset.value;
      preset.value = null;
      loading.value = false;
      gridApi.query();
      return;
    }
    await loadReferences();
  },
});

/** 拉取引用明细；失败落抽屉内错误态，不向外抛原始异常 */
async function loadReferences() {
  if (!model.value) return;
  loading.value = true;
  failed.value = false;
  try {
    references.value = await getModelReferences(model.value.id);
    gridApi.query();
  } catch (error) {
    failed.value = true;
    errorMessage.value = extractError(error);
  } finally {
    loading.value = false;
  }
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
  return message || '引用列表加载失败，请稍后重试';
}

/** 行内「引用」入口打开：按模型 id 拉取明细 */
function show(row: AgentApi.Model) {
  preset.value = null;
  drawerApi.setData(row).open();
}

/** 删除被 422 拒绝后自动打开：直接使用响应里的逐版本明细 */
function showWithReferences(
  row: AgentApi.Model,
  refs: AgentApi.ModelReference[],
) {
  preset.value = refs;
  drawerApi.setData(row).open();
}

defineExpose({ show, showWithReferences });
</script>

<template>
  <Drawer :footer="false" :class="DRAWER_WIDTH.md" title="引用明细">
    <div class="flex flex-col gap-3">
      <p v-if="model" class="text-sm text-muted-foreground">
        「{{ model.modelId }}」（{{ model.key }}）被以下 Agent 版本引用
      </p>

      <Skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
      <Alert v-else-if="failed" type="error" show-icon>
        <template #message>引用列表加载失败</template>
        <template #description>
          <div class="flex items-center gap-2 text-xs">
            <span class="text-muted-foreground">
              可稍后重试；如持续出现，请携带线索联系管理员。
            </span>
            <Button size="small" @click="loadReferences">重试</Button>
          </div>
        </template>
      </Alert>
      <Empty
        v-else-if="references.length === 0"
        description="暂无 Agent 版本引用该模型"
      />

      <Grid v-else>
        <template #status="{ row }">
          <Tag :color="statusMeta(row.status).tag">
            {{ statusMeta(row.status).label }}
          </Tag>
        </template>
        <template #model="{ row }">
          <span class="font-mono text-xs">{{ row.model || '—' }}</span>
        </template>
        <template #fallbackModel="{ row }">
          <span class="font-mono text-xs">{{ row.fallbackModel || '—' }}</span>
        </template>
      </Grid>
    </div>
  </Drawer>
</template>
