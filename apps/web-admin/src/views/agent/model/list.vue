<script lang="ts" setup>
import type { AgentModelTestResult } from '@vben/contracts';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { h, ref } from 'vue';

import {
  Page,
  useVbenModal,
  VbenDescriptions,
  VbenDescriptionsItem,
} from '@vben/common-ui';

import { Alert, Button, Modal, Switch, Tag } from 'antdv-next';
import { VxeButton } from 'vxe-pc-ui';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteModel,
  getModelList,
  getModelReferences,
  testModelConnection,
  updateModel,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { exportCsv } from '../shared/export-csv';
import { MODAL_WIDTH } from '../shared/layout';
import { ENABLED_META } from '../shared/status';
import CapabilityTags from './components/capability-tags.vue';
import { collectModelReferences } from './components/impact';
import ModelReferenceDrawer from './components/reference-drawer.vue';
import StopConfirmContent from './components/stop-confirm-content.vue';
import EmbeddingForm from './modules/embedding-form.vue';
import ModelForm from './modules/model-form.vue';
import ProviderList from './modules/provider-list.vue';

/**
 * 模型配置。
 *
 * 单价用于成本折算，改价只影响之后的新请求，不回算历史 run。
 * 供应商的地址与密钥在「供应商与密钥」里维护，密钥入库即加密。
 * 删除为物理删除：被任一 Agent 定义（含草稿与已发布，主模型或兜底模型）
 * 引用时后端返回 422，前端回填引用清单并保持弹窗打开。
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
/** 正在启停的模型 id，防止重复提交与界面抖动 */
const pendingId = ref<null | string>(null);

/** 删除确认弹窗的目标模型与引用明细（逐版本对象数组） */
const deleteTarget = ref<AgentApi.Model | null>(null);
const deleteReferences = ref<AgentApi.ModelReference[]>([]);
const deleteLoaded = ref(true);

/** 引用明细抽屉 */
const referenceDrawerRef = ref<InstanceType<
  typeof ModelReferenceDrawer
> | null>(null);

/** 正在测试连接的模型 id，防连点；结果与兜底错误填进结果弹窗 */
const testingId = ref<null | string>(null);
const testTarget = ref<AgentApi.Model | null>(null);
const testResult = ref<AgentModelTestResult | null>(null);
const testError = ref('');

function formatTokenCount(tokens: number) {
  const value = Number(tokens ?? 0);
  if (value >= 1024 * 1024) {
    return `${Number((value / (1024 * 1024)).toFixed(2))}M`;
  }
  return `${Number((value / 1024).toFixed(2))}K`;
}

function formatPrice(value: null | number | undefined) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return Number(value).toFixed(2);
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

const [DeleteModal, deleteModalApi] = useVbenModal<AgentApi.Model | null>({
  async onConfirm() {
    const row = deleteTarget.value;
    if (!row) return;
    deleteModalApi.lock();
    try {
      await deleteModel(row.id);
      message.success('模型已删除');
      deleteModalApi.close();
      await gridApi.query();
    } catch (error) {
      const refs = extractReferenceReferences(error);
      if (refs) {
        // 422：回填服务端逐版本引用清单，保持弹窗打开、列表行不动
        deleteReferences.value = refs;
        deleteLoaded.value = true;
        deleteModalApi.setState({ confirmDisabled: true });
        // 自动打开引用抽屉，直接看到剩余被引用版本
        referenceDrawerRef.value?.showWithReferences(row, refs);
      } else if (!isHandledHttpError(error)) {
        message.error('操作失败，模型未删除');
      }
      // HTTP 错误由拦截器统一弹真实原因；失败不刷新列表
    } finally {
      deleteModalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    deleteTarget.value = deleteModalApi.getData() ?? null;
  },
});

const [TestResultModal, testResultModalApi] = useVbenModal({
  footer: false,
});

const columns = [
  { field: 'key', minWidth: 150, title: '模型 Key' },
  { field: 'providerCode', minWidth: 110, title: '供应商' },
  { field: 'modelId', minWidth: 130, title: '供应商模型名' },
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
  {
    field: 'priceIn',
    slots: { default: 'priceIn' },
    title: '输入单价',
    width: 100,
  },
  {
    field: 'priceCachedIn',
    slots: { default: 'priceCachedIn' },
    title: '缓存单价',
    width: 100,
  },
  {
    field: 'priceOut',
    slots: { default: 'priceOut' },
    title: '输出单价',
    width: 100,
  },
  {
    field: 'capabilities',
    slots: { default: 'capabilities' },
    title: '能力',
    width: 160,
  },
  { field: 'status', slots: { default: 'status' }, title: '状态', width: 110 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 230,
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

function capabilityKeys(row: AgentApi.Model) {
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

/** 删除前按引用明细接口预检；有引用禁用确认按钮，取不到时走降级提示 */
async function onDelete(row: AgentApi.Model) {
  deleteTarget.value = row;
  deleteReferences.value = [];
  deleteLoaded.value = false;
  deleteModalApi.setState({ confirmDisabled: true });
  deleteModalApi.setData(row).open();
  try {
    const refs = await getModelReferences(row.id);
    deleteReferences.value = refs;
    deleteLoaded.value = true;
    deleteModalApi.setState({ confirmDisabled: refs.length > 0 });
  } catch {
    // 无权限或接口异常：允许提交，真实拦截由后端 422 兜底
    deleteLoaded.value = false;
    deleteModalApi.setState({ confirmDisabled: false });
  }
}

/**
 * 从 422 响应体提取引用该模型的逐版本明细；非 422 或清单为空时返回 null。
 */
function extractReferenceReferences(
  error: unknown,
): AgentApi.ModelReference[] | null {
  const response = (
    error as {
      response?: {
        status?: number;
        data?: { details?: { agents?: unknown } };
      };
    }
  )?.response;
  if (response?.status !== 422) return null;
  const agents = response.data?.details?.agents;
  if (!Array.isArray(agents) || agents.length === 0) return null;
  return agents.filter((item): item is AgentApi.ModelReference => {
    if (!item || typeof item !== 'object') return false;
    const record = item as Record<string, unknown>;
    return 'key' in record && 'version' in record;
  });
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

/** 从错误里取可读线索；取不到时退化为通用文案，不向外抛原始异常 */
function readErrorMessage(error: unknown): string {
  const responseData = (error as { response?: { data?: unknown } })?.response
    ?.data;
  if (responseData && typeof responseData === 'object') {
    const record = responseData as Record<string, unknown>;
    const text = record.error ?? record.message;
    if (typeof text === 'string' && text) return text;
  }
  return error instanceof Error ? error.message : String(error);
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
    <ModelReferenceDrawer ref="referenceDrawerRef" />
    <DeleteModal
      :class="MODAL_WIDTH.sm"
      confirm-text="确认删除"
      title="删除模型"
    >
      <StopConfirmContent
        action="delete"
        :code="deleteTarget?.key"
        :loaded="deleteLoaded"
        :name="deleteTarget?.modelId ?? ''"
        :references="deleteReferences"
        kind="model"
      />
    </DeleteModal>
    <TestResultModal :class="MODAL_WIDTH.sm" title="测试连接">
      <div class="flex flex-col gap-3">
        <p class="text-sm text-muted-foreground">
          「{{ testTarget?.modelId }}」（{{ testTarget?.key }}）
        </p>
        <div v-if="testingId" class="text-sm text-muted-foreground">
          正在请求供应商 /models，超时 5 秒自动终止…
        </div>
        <Alert v-if="testError" type="error" show-icon :message="testError" />
        <VbenDescriptions
          v-if="testResult"
          :column="{ xs: 1, sm: 1 }"
          bordered
          size="small"
        >
          <VbenDescriptionsItem label="连通状态">
            <Tag :color="testResult.ok ? 'green' : 'red'">
              {{ testResult.ok ? '连通成功' : '连接失败' }}
            </Tag>
          </VbenDescriptionsItem>
          <VbenDescriptionsItem label="耗时">
            <span class="font-mono text-xs">{{ testResult.latencyMs }} ms</span>
          </VbenDescriptionsItem>
          <VbenDescriptionsItem label="模型条数">
            {{ testResult.modelCount }}
          </VbenDescriptionsItem>
          <VbenDescriptionsItem label="探测方式">
            {{
              testResult.mode === 'chat'
                ? '最小对话探测（/models 不可用）'
                : '模型列表（/models）'
            }}
          </VbenDescriptionsItem>
          <VbenDescriptionsItem
            v-if="!testResult.ok && testResult.error"
            label="错误文案"
          >
            <span class="text-destructive">{{ testResult.error }}</span>
          </VbenDescriptionsItem>
        </VbenDescriptions>
      </div>
    </TestResultModal>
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
          :disabled="pendingId === row.id"
          :loading="pendingId === row.id"
          :checked-children="ENABLED_META.enabled.label"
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
