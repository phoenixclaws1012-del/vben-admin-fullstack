<script lang="ts" setup>
import type { AgentModelTestResult } from '@vben/contracts';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { h, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';

import { Button, Modal, Switch } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getModelList, testModelConnection, updateModel } from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { MODAL_WIDTH } from '../shared/layout';
import { ENABLED_META } from '../shared/status';
import { capabilityLabels, modelExportColumns, useModelColumns } from './data';
import {
  capabilityKeys,
  formatPrice,
  formatTokenCount,
  readErrorMessage,
} from './model';
import CapabilityTags from './modules/capability-tags.vue';
import DeleteModelModalComponent from './modules/delete-model-modal.vue';
import EmbeddingForm from './modules/embedding-form.vue';
import { collectModelReferences } from './modules/impact';
import ModelForm from './modules/model-form.vue';
import ProviderList from './modules/provider-list.vue';
import ModelReferenceDrawer from './modules/reference-drawer.vue';
import StopConfirmContent from './modules/stop-confirm-content.vue';
import TestResultContent from './modules/test-result-content.vue';

/**
 * 模型配置。
 *
 * 单价用于成本折算，改价只影响之后的新请求，不回算历史 run。
 * 供应商的地址与密钥在「供应商与密钥」里维护，密钥入库即加密。
 * 删除为物理删除：被任一 Agent 定义（含草稿与已发布，主模型或兜底模型）
 * 引用时后端返回 422，前端回填引用清单并保持弹窗打开。
 */
const rows = ref<AgentApi.Model[]>([]);
/** 正在启停的模型 id，防止重复提交与界面抖动 */
const pendingId = ref<null | string>(null);

/** 引用明细抽屉 */
const referenceDrawerRef = ref<InstanceType<
  typeof ModelReferenceDrawer
> | null>(null);

/** 正在测试连接的模型 id，防连点；结果与兜底错误填进结果弹窗 */
const testingId = ref<null | string>(null);
const testTarget = ref<AgentApi.Model | null>(null);
const testResult = ref<AgentModelTestResult | null>(null);
const testError = ref('');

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

const [DeleteModelConfirm, deleteModelModalApi] = useVbenModal({
  connectedComponent: DeleteModelModalComponent,
  destroyOnClose: true,
});

const [TestResultModal, testResultModalApi] = useVbenModal({
  footer: false,
});

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: useModelColumns(),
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

/** 打开引用明细抽屉：展示哪些 Agent 版本引用了该模型 */
function onReference(row: AgentApi.Model) {
  referenceDrawerRef.value?.show(row);
}

/** 列表直接启停；失败回滚到原状态并提示 */
async function onToggleModel(row: AgentApi.Model) {
  const willEnable = row.status !== 1;
  if (willEnable) {
    await applyModelStatus(row, 1);
    return;
  }
  // 停用前统计引用方；取不到定义列表时组件内降级为“无法获取引用信息”
  const refs = await collectModelReferences(row.key);
  Modal.confirm({
    title: '停用模型',
    okText: '确认停用',
    okButtonProps: { danger: true },
    maskClosable: false,
    content: h(StopConfirmContent, {
      agentKeys: refs.agentKeys,
      kind: 'model',
      loaded: refs.loaded,
      name: row.modelId,
    }),
    async onOk() {
      await applyModelStatus(row, 0);
    },
  });
}

async function applyModelStatus(row: AgentApi.Model, status: 0 | 1) {
  if (pendingId.value) return;
  pendingId.value = row.id;
  const previous = row.status;
  try {
    await updateModel(row.id, { status });
    row.status = status;
    message.success(status === 1 ? '模型已启用' : '模型已停用');
  } catch {
    row.status = previous;
    message.error('操作失败，模型状态未变更');
    gridApi.query();
  } finally {
    pendingId.value = null;
  }
}

function onDelete(row: AgentApi.Model) {
  deleteModelModalApi.setData(row).open();
}

/** 422 拦截：把剩余被引用版本交给引用抽屉展示 */
function onDeleteBlocked(row: AgentApi.Model, refs: AgentApi.ModelReference[]) {
  referenceDrawerRef.value?.showWithReferences(row, refs);
}

/** 测试连接：先开结果弹窗再请求；结果用 Modal + Descriptions 展示，不用 message 承载 */
async function onTestConnection(row: AgentApi.Model) {
  if (testingId.value) return;
  testingId.value = row.id;
  testTarget.value = row;
  testResult.value = null;
  testError.value = '';
  testResultModalApi.setData(row).open();
  try {
    testResult.value = await testModelConnection(row.id);
  } catch (error) {
    testError.value = readErrorMessage(error);
    // HTTP 业务失败（模型不存在 / 供应商停用 / 密钥无法解密）的可读原因由拦截器统一弹出；
    // 这里只对非 HTTP 异常再兜底弹一次，避免重复提示。
    if (!isHandledHttpError(error)) {
      message.error(testError.value);
    }
  } finally {
    testingId.value = null;
  }
}

function onExport() {
  exportCsv(
    'agent-models',
    modelExportColumns,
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
    <ModelReferenceDrawer ref="referenceDrawerRef" />
    <DeleteModelConfirm
      @deleted="gridApi.query()"
      @references="onDeleteBlocked"
    />
    <TestResultModal :class="MODAL_WIDTH.sm" title="测试连接">
      <TestResultContent
        :error="testError"
        :result="testResult"
        :target="testTarget"
        :testing="Boolean(testingId)"
      />
    </TestResultModal>
    <Grid
      table-title="模型配置"
      table-title-help="单价按「元 / 百万 tokens」计价，成本由 token 用量折算"
    >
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
        <span class="font-mono text-xs text-muted-foreground">{{
          formatTokenCount(row.contextWindow)
        }}</span>
      </template>
      <template #maxOutput="{ row }">
        <span class="font-mono text-xs text-muted-foreground">
          {{
            row.capabilities?.embedding ? '—' : formatTokenCount(row.maxOutput)
          }}
        </span>
      </template>
      <template #priceIn="{ row }">
        <span class="font-mono text-xs text-muted-foreground">{{
          formatPrice(row.priceIn)
        }}</span>
      </template>
      <template #priceCachedIn="{ row }">
        <span class="font-mono text-xs text-muted-foreground">
          {{
            row.capabilities?.embedding ? '—' : formatPrice(row.priceCachedIn)
          }}
        </span>
      </template>
      <template #priceOut="{ row }">
        <span class="font-mono text-xs text-muted-foreground">
          {{ row.capabilities?.embedding ? '—' : formatPrice(row.priceOut) }}
        </span>
      </template>
      <template #capabilities="{ row }">
        <CapabilityTags
          v-if="capabilityKeys(row).length > 0"
          :keys="capabilityKeys(row)"
          :labels="capabilityLabels"
        />
        <span v-else class="text-muted-foreground">—</span>
      </template>
      <template #status="{ row }">
        <Switch
          v-access:code="'Agent:Model:Edit'"
          :checked="row.status === 1"
          :checked-children="ENABLED_META.enabled.label"
          :disabled="pendingId === row.id"
          :loading="pendingId === row.id"
          :un-checked-children="ENABLED_META.disabled.label"
          size="small"
          @change="onToggleModel(row)"
        />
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
        <Button
          v-access:code="'Agent:Model:Edit'"
          :disabled="Boolean(testingId) && testingId !== row.id"
          :loading="testingId === row.id"
          size="small"
          type="link"
          @click="onTestConnection(row)"
        >
          测试连接
        </Button>
        <Button
          v-access:code="'Agent:Model:List'"
          size="small"
          type="link"
          @click="onReference(row)"
        >
          引用
        </Button>
        <Button
          v-access:code="'Agent:Model:Delete'"
          danger
          size="small"
          type="link"
          @click="onDelete(row)"
        >
          删除
        </Button>
      </template>
    </Grid>
  </Page>
</template>
