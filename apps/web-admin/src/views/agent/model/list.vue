<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getModelList } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';

import { exportCsv } from '../shared/export-csv';
import EmbeddingForm from './modules/embedding-form.vue';
import ModelForm from './modules/model-form.vue';
import ProviderList from './modules/provider-list.vue';

/**
 * 模型配置。
 *
 * 单价用于成本折算，改价只影响之后的新请求，不回算历史 run。
 * 供应商的地址与密钥在「供应商与密钥」里维护，密钥入库即加密。
 */
const capabilityLabels: Record<string, string> = {
  reasoning: '推理',
  streaming: '流式',
  structuredOutput: '结构化',
  toolCall: '工具',
  vision: '视觉',
  embedding: '向量',
};

const rows = ref<AgentApi.Model[]>([]);

function formatTokenCount(tokens: number) {
  const value = Number(tokens ?? 0);
  if (value >= 1024 * 1024) {
    return `${Number((value / (1024 * 1024)).toFixed(2))}M`;
  }
  return `${Number((value / 1024).toFixed(2))}K`;
}

const [ModelFormModal, modelFormModalApi] = useVbenModal({
  connectedComponent: ModelForm,
  destroyOnClose: true,
});

const [EmbeddingFormModal, embeddingFormModalApi] = useVbenModal({
  connectedComponent: EmbeddingForm,
  destroyOnClose: true,
});

const [ProviderListModal, providerListModalApi] = useVbenModal({
  connectedComponent: ProviderList,
  destroyOnClose: true,
  footer: false,
});

const columns = [
  { field: 'providerCode', minWidth: 110, title: '供应商' },
  { field: 'modelId', minWidth: 130, title: '模型名' },
  {
    field: 'contextWindow',
    slots: { default: 'contextWindow' },
    title: '上下文窗口',
    width: 100,
  },
  {
    field: 'maxOutput',
    slots: { default: 'maxOutput' },
    title: '最大输出',
    width: 100,
  },
  { field: 'priceIn', title: '输入单价', width: 90 },
  {
    field: 'priceCachedIn',
    slots: { default: 'priceCachedIn' },
    title: '缓存单价',
    width: 90,
  },
  {
    field: 'priceOut',
    slots: { default: 'priceOut' },
    title: '输出单价',
    width: 90,
  },
  {
    field: 'capabilities',
    slots: { default: 'capabilities' },
    title: '能力',
    width: 150,
  },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 80 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 80,
  },
];

const exportColumns = columns.flatMap((item) =>
  item.field ? [{ key: item.field, title: item.title }] : [],
);

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns,
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => {
          const list = await getModelList();
          rows.value = list;
          return { items: list, total: list.length };
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: false,
      zoom: true,
    },
  } as VxeTableGridOptions<AgentApi.Model>,
});

function capabilityTags(row: AgentApi.Model) {
  return Object.entries(row.capabilities ?? {})
    .filter(([, enabled]) => enabled)
    .map(([key]) => key);
}

function onAddLlm() {
  modelFormModalApi.setData(null).open();
}

function onAddEmbedding() {
  embeddingFormModalApi.setData(null).open();
}

function onEdit(row: AgentApi.Model) {
  (row.capabilities?.embedding ? embeddingFormModalApi : modelFormModalApi)
    .setData(row)
    .open();
}

function onExport() {
  exportCsv(
    'agent-models',
    exportColumns,
    rows.value as unknown as Record<string, unknown>[],
  );
}

function onProvidersChanged() {
  gridApi.query();
}
</script>

<template>
  <Page auto-content-height>
    <ModelFormModal @success="gridApi.query()" />
    <EmbeddingFormModal @success="gridApi.query()" />
    <ProviderListModal @changed="onProvidersChanged" />
    <Grid table-title="模型配置">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'Agent:Model:Create'"
              type="primary"
              @click="onAddLlm"
            >
              新增对话模型
            </Button>
            <Button
              v-access:code="'Agent:Model:Create'"
              @click="onAddEmbedding"
            >
              新增向量模型
            </Button>
            <Button
              v-access:code="'Agent:Model:Edit'"
              @click="providerListModalApi.open()"
            >
              供应商与密钥
            </Button>
          </template>
          <template #icons>
            <VxeButton
              circle
              icon="vxe-icon-download"
              title="导出 CSV"
              @click="onExport"
            />
          </template>
        </TableToolbar>
      </template>
      <template #contextWindow="{ row }">
        <span>{{ formatTokenCount(row.contextWindow) }}</span>
      </template>
      <template #maxOutput="{ row }">
        <span>
          {{
            row.capabilities?.embedding ? '—' : formatTokenCount(row.maxOutput)
          }}
        </span>
      </template>
      <template #priceCachedIn="{ row }">
        <span>{{ row.capabilities?.embedding ? '—' : row.priceCachedIn }}</span>
      </template>
      <template #priceOut="{ row }">
        <span>{{ row.capabilities?.embedding ? '—' : row.priceOut }}</span>
      </template>
      <template #capabilities="{ row }">
        <template v-if="capabilityTags(row).length > 0">
          <Tag
            v-for="key in capabilityTags(row).slice(0, 1)"
            :key="key"
            class="mr-1"
          >
            {{ capabilityLabels[key] ?? key }}
          </Tag>
          <Tag v-if="capabilityTags(row).length > 1" class="mr-1">
            +{{ capabilityTags(row).length - 1 }}
          </Tag>
        </template>
        <span v-else class="text-foreground/40">—</span>
      </template>
      <template #status="{ row }">
        <Tag :color="row.status === 1 ? 'green' : 'default'">
          {{ row.status === 1 ? '启用' : '停用' }}
        </Tag>
      </template>
      <template #action="{ row }">
        <Button
          v-access:code="'Agent:Model:Edit'"
          size="small"
          type="link"
          @click="onEdit(row)"
        >
          编辑
        </Button>
      </template>
    </Grid>
  </Page>
</template>
