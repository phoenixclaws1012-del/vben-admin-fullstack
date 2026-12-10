<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import { MODAL_WIDTH } from '../../shared/layout';
import { DEFINITION_STATUS_META, unknownMeta } from '../../shared/status';

/**
 * 版本历史弹窗。
 *
 * 同一个 key 下的全部版本：版本号、状态、主模型、更新时间，
 * 按版本号倒序展示；只读，不提供编辑入口。
 */
interface HistoryData {
  key: string;
  versions: AgentApi.Definition[];
}

const currentKey = ref('');
const versions = ref<AgentApi.Definition[]>([]);

/** 状态文案与颜色统一走 shared/status.ts，未知状态降级为中性样式 */
function statusMeta(status: AgentApi.Definition['status']) {
  return DEFINITION_STATUS_META[status] ?? unknownMeta(status);
}

const columns = [
  { field: 'version', title: '版本', width: 90 },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 100 },
  { field: 'model', minWidth: 150, title: '主模型' },
  { field: 'fallbackModel', minWidth: 150, title: '兜底模型' },
  { field: 'updateTime', minWidth: 170, title: '更新时间' },
];

const [Grid] = useVbenVxeGrid({
  gridOptions: {
    columns,
    height: 260,
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => ({
          items: versions.value,
          total: versions.value.length,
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
  } as VxeTableGridOptions<AgentApi.Definition>,
});

const [Modal, modalApi] = useVbenModal<HistoryData>({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    currentKey.value = data?.key ?? '';
    versions.value = (data?.versions ?? []).toSorted(
      (a, b) => b.version - a.version,
    );
  },
});
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" :title="`版本历史 · ${currentKey}`">
    <Grid>
      <template #status="{ row }">
        <Tag :color="statusMeta(row.status).tag">
          {{ statusMeta(row.status).label }}
        </Tag>
      </template>
    </Grid>
  </Modal>
</template>
