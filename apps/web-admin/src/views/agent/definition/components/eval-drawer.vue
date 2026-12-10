<script lang="ts" setup>
import type { AgentEvalCase, AgentEvalReport } from '@vben/contracts';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import {
  useVbenDrawer,
  useVbenForm,
  useVbenModal,
  VbenDescriptions,
  VbenDescriptionsItem,
} from '@vben/common-ui';

import { Alert, Button, Skeleton, Switch, Tag } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  createEvalCase,
  deleteEvalCase,
  getEvalCaseList,
  getMetricList,
  runEval,
  updateEvalCase,
} from '#/api/agent';
import TableToolbar from '#/components/table-toolbar.vue';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { DRAWER_WIDTH, MODAL_WIDTH } from '../../shared/layout';
import { DEFINITION_STATUS_META, unknownMeta } from '../../shared/status';

/** 用例表单值：tags 以逗号字符串录入，提交前拆分 */
interface CaseFormValues {
  enabled: boolean;
  expected: string[];
  input: string;
  tags?: string;
}

/** 指标选项 */
interface MetricOption {
  disabled?: boolean;
  label: string;
  value: string;
}

/**
 * 评测用例抽屉。
 *
 * 按 Agent key 维护 golden set：顶部展示 key / 版本 / 状态，可手动跑一次
 * 评测（只读，不改发布状态）；下方用例表支持新增、编辑、启停与删除。
 * 没有启用用例时评测返回 applicable=false，页面明确提示「发布时不会评测」，
 * 不展示成 0% 通过率。
 */
const { hasAccessByCodes } = useAccess();
const canEdit = computed(() => hasAccessByCodes(['Agent:Definition:Edit']));

const definition = ref<AgentApi.Definition | null>(null);
const cases = ref<AgentEvalCase[]>([]);
const casesLoading = ref(false);
const casesFailed = ref(false);
const report = ref<AgentEvalReport | null>(null);
const running = ref(false);
const metricOptions = ref<MetricOption[]>([]);
const editing = ref<AgentEvalCase | null>(null);
const deleteTarget = ref<AgentEvalCase | null>(null);
/** 正在切换启停的用例 id，防止连点 */
const toggling = ref<Set<string>>(new Set());

function statusMeta(status: AgentApi.Definition['status']) {
  return DEFINITION_STATUS_META[status] ?? unknownMeta(status);
}

const columns = [
  { field: 'input', minWidth: 240, title: '输入' },
  { field: 'expected', slots: { default: 'expected' }, title: '期望指标' },
  { field: 'enabled', slots: { default: 'enabled' }, title: '启用', width: 90 },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 130,
  },
];

const [Grid, gridApi] = useVbenVxeGrid<AgentEvalCase>({
  gridOptions: {
    columns,
    height: 300,
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async () => ({ items: cases.value, total: cases.value.length }),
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
  } as VxeTableGridOptions<AgentEvalCase>,
});

const schema: VbenFormSchema[] = [
  {
    component: 'Textarea',
    componentProps: { rows: 4, placeholder: '用户可能提出的问题' },
    fieldName: 'input',
    label: '输入',
    rules: 'required',
  },
  {
    component: 'Select',
    componentProps: {
      maxTagCount: 3,
      mode: 'multiple',
      optionFilterProp: 'label',
      options: metricOptions.value,
      placeholder: '选择期望命中的指标',
      showSearch: true,
    },
    fieldName: 'expected',
    formItemClass: 'col-span-2 md:col-span-2',
    label: '期望指标',
    rules: 'selectRequired',
  },
  {
    component: 'Input',
    componentProps: { placeholder: '逗号分隔，可选' },
    fieldName: 'tags',
    label: '标签',
  },
  {
    component: 'Switch',
    fieldName: 'enabled',
    label: '参与评测',
  },
];

const [Form, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-1',
    labelWidth: 'auto',
  },
  schema,
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

const [Modal, modalApi] = useVbenModal<AgentEvalCase | null>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) {
      message.warning('请检查表单中标红的必填项');
      return;
    }
    const values = (await formApi.getValues()) as CaseFormValues;
    const expected = normalizeList(values.expected ?? []);
    if (expected.length === 0) {
      message.warning('期望指标至少选择一项');
      return;
    }
    const tags = normalizeList(values.tags ?? '');
    const payload = {
      enabled: values.enabled,
      expected,
      input: values.input.trim(),
      tags,
    };
    modalApi.lock();
    try {
      if (editing.value) {
        await updateEvalCase(editing.value.id, payload);
        message.success('用例已保存');
      } else {
        if (!definition.value) return;
        await createEvalCase({ ...payload, agentKey: definition.value.key });
        message.success('已新增用例');
      }
      modalApi.close();
      loadCases();
    } catch (error) {
      if (!isHandledHttpError(error)) message.error('保存失败，请稍后重试');
    } finally {
      modalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    editing.value = data ?? null;
    if (data) {
      formApi.setValues({
        enabled: data.enabled,
        expected: data.expected,
        input: data.input,
        tags: data.tags.join(','),
      });
    } else {
      formApi.reset();
      formApi.setValues({ enabled: true, expected: [], input: '', tags: '' });
    }
  },
});

const [DeleteModal, deleteModalApi] = useVbenModal<AgentEvalCase | null>({
  async onConfirm() {
    const row = deleteTarget.value;
    if (!row) return;
    deleteModalApi.lock();
    try {
      await deleteEvalCase(row.id);
      message.success('已删除用例');
      deleteModalApi.close();
      loadCases();
    } catch (error) {
      if (!isHandledHttpError(error)) message.error('删除失败，请稍后重试');
    } finally {
      deleteModalApi.lock(false);
    }
  },
  onOpenChange(isOpen) {
    if (!isOpen) return;
    deleteTarget.value = deleteModalApi.getData() ?? null;
  },
});

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Definition>({
  footer: false,
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    definition.value = data;
    report.value = null;
    cases.value = [];
    deleteTarget.value = null;
    editing.value = null;
    await Promise.all([loadCases(), loadMetrics()]);
  },
});

/** 加载指标目录，作为期望指标的可选项；停用指标置灰但保留历史值可见 */
async function loadMetrics() {
  try {
    const metrics = await getMetricList();
    metricOptions.value = metrics.map((item) => ({
      disabled: item.status !== 1,
      label: `${item.name}（${item.key}）`,
      value: item.key,
    }));
    formApi.updateSchema([
      {
        componentProps: { options: metricOptions.value },
        fieldName: 'expected',
      },
    ]);
  } catch (error) {
    // 选项加载失败不阻断用例维护：表单可回填已有值，新增时再提示
    if (!isHandledHttpError(error)) message.error('指标目录加载失败');
  }
}

/** 加载用例列表；加载 / 空态 / 失败三种状态互斥，不出现空白抽屉 */
async function loadCases() {
  if (!definition.value) return;
  casesLoading.value = true;
  casesFailed.value = false;
  try {
    const res = await getEvalCaseList(definition.value.key);
    cases.value = res.items;
  } catch (error) {
    casesFailed.value = true;
    if (!isHandledHttpError(error)) message.error('用例加载失败');
  } finally {
    casesLoading.value = false;
    gridApi.query();
  }
}

/** 立即评测：只读调用，不改定义状态；失败提示走全局 message */
async function onRun() {
  if (!definition.value || running.value) return;
  running.value = true;
  report.value = null;
  try {
    report.value = await runEval(definition.value.id);
  } catch (error) {
    if (!isHandledHttpError(error)) message.error('评测执行失败，请稍后重试');
  } finally {
    running.value = false;
  }
}

/** 列表内启停：成功才落盘，失败回滚原状态并提示 */
async function onToggle(row: AgentEvalCase, next: boolean) {
  if (toggling.value.has(row.id)) return;
  const previous = row.enabled;
  toggling.value.add(row.id);
  try {
    await updateEvalCase(row.id, {
      enabled: next,
      expected: row.expected,
      input: row.input,
      tags: row.tags,
    });
    row.enabled = next;
    message.success(next ? '已启用' : '已停用');
  } catch (error) {
    row.enabled = previous;
    if (!isHandledHttpError(error)) message.error('操作失败，状态未变更');
    loadCases();
  } finally {
    toggling.value.delete(row.id);
  }
}

function onCreate() {
  modalApi.setData(null).open();
}

function onEdit(row: AgentEvalCase) {
  modalApi.setData(row).open();
}

function onDelete(row: AgentEvalCase) {
  deleteModalApi.setData(row).open();
}

/** 提交前对指标 / 标签做 trim、去空白、去重（大小写不敏感） */
function normalizeList(values: string | string[]): string[] {
  const list = Array.isArray(values)
    ? values
    : String(values)
        .split(',')
        .map((item) => item.trim());
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    const value = String(raw ?? '').trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    result.push(value);
  }
  return result;
}

function passText(accuracy: number) {
  return `${(accuracy * 100).toFixed(1)}%`;
}

function show(definitionRow: AgentApi.Definition) {
  drawerApi.setData(definitionRow).open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :class="DRAWER_WIDTH.md" title="评测用例">
    <div class="flex flex-col gap-4">
      <VbenDescriptions
        v-if="definition"
        :column="{ xs: 1, sm: 2, xl: 3 }"
        bordered
        size="small"
      >
        <VbenDescriptionsItem label="Agent Key">
          <span class="break-all font-mono text-xs">{{ definition.key }}</span>
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="当前版本">
          v{{ definition.version }}
        </VbenDescriptionsItem>
        <VbenDescriptionsItem label="状态">
          <Tag :color="statusMeta(definition.status).tag">
            {{ statusMeta(definition.status).label }}
          </Tag>
        </VbenDescriptionsItem>
      </VbenDescriptions>

      <div class="flex items-center justify-between gap-2">
        <Button
          v-access:code="'Agent:Definition:List'"
          :loading="running"
          type="primary"
          @click="onRun"
        >
          立即评测
        </Button>
        <span class="text-xs text-muted-foreground">
          只跑一次 golden set，不改动发布状态
        </span>
      </div>

      <div>
        <Alert
          v-if="report && !report.applicable"
          show-icon
          type="info"
          message="没有启用用例，发布时不会评测"
        />
        <div v-else-if="report" class="space-y-2">
          <div class="flex items-center gap-4 text-sm">
            <span>
              通过率：
              <span
                class="font-semibold"
                :class="
                  report.accuracy >= 0.85 ? 'text-success' : 'text-destructive'
                "
              >
                {{ passText(report.accuracy) }}
              </span>
            </span>
            <span class="text-muted-foreground">
              通过 {{ report.passed }} / {{ report.total }}
            </span>
          </div>
          <Alert v-if="report.failures.length > 0" show-icon type="warning">
            <template #message>首个失败用例</template>
            <template #description>
              <div class="space-y-1 text-xs">
                <div>输入：{{ report.failures[0]?.input }}</div>
                <div>
                  期望：{{ report.failures[0]?.expected.join(' / ') || '无' }}
                </div>
                <div>实际选中：{{ report.failures[0]?.picked ?? '无' }}</div>
              </div>
            </template>
          </Alert>
          <Alert v-else show-icon type="success" message="全部用例通过" />
        </div>
        <Alert
          v-else-if="!running"
          show-icon
          type="info"
          message="点击「立即评测」跑一次 golden set 回归"
        />
      </div>

      <Skeleton v-if="casesLoading" active :paragraph="{ rows: 5 }" />
      <Alert v-else-if="casesFailed" show-icon type="error">
        <template #message>用例加载失败</template>
        <template #description>
          <div class="flex items-center gap-2 text-xs">
            <span>可稍后重试；如持续出现，请联系管理员。</span>
            <Button size="small" @click="loadCases">重试</Button>
          </div>
        </template>
      </Alert>
      <Grid v-else table-title="用例列表">
        <template #toolbar-tools>
          <TableToolbar>
            <template #buttons>
              <Button
                v-access:code="'Agent:Definition:Edit'"
                size="small"
                type="primary"
                @click="onCreate"
              >
                新增用例
              </Button>
            </template>
          </TableToolbar>
        </template>
        <template #expected="{ row }">
          <Tag v-for="item in row.expected" :key="item" class="mr-1">
            {{ item }}
          </Tag>
          <span
            v-if="row.expected.length === 0"
            class="text-xs text-muted-foreground"
          >
            —
          </span>
        </template>
        <template #enabled="{ row }">
          <Switch
            v-if="canEdit"
            :checked="row.enabled"
            :disabled="toggling.has(row.id)"
            :loading="toggling.has(row.id)"
            @change="(checked) => onToggle(row, Boolean(checked))"
          />
          <Tag v-else :color="row.enabled ? 'green' : 'default'">
            {{ row.enabled ? '启用' : '停用' }}
          </Tag>
        </template>
        <template #action="{ row }">
          <Button
            size="small"
            type="link"
            v-access:code="'Agent:Definition:Edit'"
            @click="onEdit(row)"
          >
            编辑
          </Button>
          <Button
            danger
            size="small"
            type="link"
            v-access:code="'Agent:Definition:Edit'"
            @click="onDelete(row)"
          >
            删除
          </Button>
        </template>
      </Grid>
    </div>
  </Drawer>

  <Modal :class="MODAL_WIDTH.md" :title="editing ? '编辑用例' : '新增用例'">
    <Form class="mx-4" />
  </Modal>

  <DeleteModal :class="MODAL_WIDTH.sm" title="删除用例">
    <div class="space-y-2 text-sm">
      <p>确认删除这条评测用例吗？删除后不可恢复。</p>
      <p class="break-all text-muted-foreground">
        {{ deleteTarget?.input }}
      </p>
    </div>
  </DeleteModal>
</template>
