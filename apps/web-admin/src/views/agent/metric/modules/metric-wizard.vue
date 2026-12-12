<script lang="ts" setup>
import type {
  AgentDefinition,
  AgentMetricPreviewResult,
  MetricComparison,
  MetricGrain,
} from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { computed, reactive, ref, watch } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';

import {
  Alert,
  Button,
  Collapse,
  CollapsePanel,
  DateRangePicker,
  Empty,
  Form,
  FormItem,
  Input,
  Select,
  Steps,
  Switch,
  Tag,
  TextArea,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  createMetric,
  generateMetricEvalCases,
  getDefinitionList,
  getMetricTables,
  previewMetric,
  updateMetric,
} from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { MODAL_WIDTH } from '../../shared/layout';
import { AGGREGATION_OPTIONS } from '../data';
import { buildMetricPayload, splitList } from '../model';

/** 向导表单值：字段名与 MetricFormValues 对齐，方便复用提交逻辑 */
interface WizardValues {
  aggregation: AgentApi.Metric['aggregation'];
  dimensions: string;
  expression: string;
  filters: string;
  key: string;
  measure: string;
  name: string;
  sourceTable: string;
  synonyms: string;
  timeField: string;
  unit: string;
}

const emit = defineEmits<{ success: [] }>();

const { hasAccessByCodes } = useAccess();
const canGenerateEval = computed(() =>
  hasAccessByCodes(['Agent:Definition:Edit']),
);

const step = ref(0);
const loading = ref(false);
const tables = ref<AgentApi.MetricTable[]>([]);
const optionsLoaded = ref(false);
const definitions = ref<AgentDefinition[]>([]);
const draft = ref<AgentApi.Metric | null>(null);
const preview = ref<AgentMetricPreviewResult | null>(null);
const previewError = ref('');
const previewing = ref(false);
const range = ref<[dayjs.Dayjs, dayjs.Dayjs]>([
  dayjs().subtract(6, 'day').startOf('day'),
  dayjs().endOf('day'),
]);
const dimension = ref('');
const grain = ref<'' | MetricGrain>('');
const comparison = ref<MetricComparison>('none');
const generateEval = ref(true);
const agentKey = ref('');
const formRef = ref();

const form = reactive<WizardValues>({
  aggregation: 'count',
  dimensions: 'dept_id,username',
  expression: '',
  filters: '[]',
  key: '',
  measure: '*',
  name: '',
  sourceTable: 'sys_user',
  synonyms: '',
  timeField: 'create_time',
  unit: '人',
});

const selectedTable = computed(() =>
  tables.value.find((table) => table.table === form.sourceTable),
);

const tableOptions = computed(() =>
  tables.value.map((table) => ({
    label: `${table.label}（${table.table}）`,
    value: table.table,
  })),
);

const columnOptions = computed(() =>
  (selectedTable.value?.columns ?? []).map((column) => ({
    label: `${column.name}（${column.dataType}）`,
    value: column.name,
  })),
);

const timeColumnOptions = computed(() => {
  const columns = selectedTable.value?.columns ?? [];
  const timeColumns = columns.filter(
    (column) =>
      column.dataType.includes('timestamp') || column.dataType.includes('date'),
  );
  return (timeColumns.length > 0 ? timeColumns : columns).map((column) => ({
    label: `${column.name}（${column.dataType}）`,
    value: column.name,
  }));
});

const aggregationOptions = AGGREGATION_OPTIONS.filter(
  (item) => item.value !== 'custom',
);

const measureOptions = computed(() => {
  if (form.aggregation === 'count') {
    return [{ label: '*（全部记录）', value: '*' }];
  }
  return columnOptions.value;
});

const dimensionOptions = computed(() =>
  (selectedTable.value?.dimensions ?? []).map((item) => ({
    label: item === 'dept_id' ? '部门（dept_id）' : `用户名（${item}）`,
    value: item,
  })),
);

const agentOptions = computed(() => {
  const byKey = new Map<string, AgentDefinition>();
  for (const item of definitions.value) {
    if (item.status !== 'published') continue;
    const current = byKey.get(item.key);
    if (!current || item.version > current.version) byKey.set(item.key, item);
  }
  return [...byKey.values()].map((item) => ({
    label: `${item.name}（${item.key} v${item.version}）`,
    value: item.key,
  }));
});

const comparisonDisabled = computed(
  () => Boolean(dimension.value) || Boolean(grain.value),
);

const emptyPreview = computed(() =>
  Boolean(preview.value && preview.value.rowCount === 0),
);

function reset() {
  step.value = 0;
  loading.value = false;
  draft.value = null;
  preview.value = null;
  previewError.value = '';
  previewing.value = false;
  optionsLoaded.value = false;
  dimension.value = '';
  grain.value = '';
  comparison.value = 'none';
  generateEval.value = true;
  agentKey.value = '';
  range.value = [
    dayjs().subtract(6, 'day').startOf('day'),
    dayjs().endOf('day'),
  ];
  Object.assign(form, {
    aggregation: 'count',
    dimensions: 'dept_id,username',
    expression: '',
    filters: '[]',
    key: '',
    measure: '*',
    name: '',
    sourceTable: 'sys_user',
    synonyms: '',
    timeField: 'create_time',
    unit: '人',
  });
}

/** 打开时拉取表元数据与已发布 Agent；失败不阻塞手填 */
async function loadOptions() {
  const [tableResult, definitionResult] = await Promise.all([
    getMetricTables().catch(() => []),
    getDefinitionList().catch(() => []),
  ]);
  tables.value = tableResult;
  definitions.value = definitionResult;
  optionsLoaded.value = true;
  const first = tableResult[0];
  if (first) {
    form.sourceTable = first.table;
    form.dimensions = first.dimensions.join(',');
    form.timeField = suggestTimeField(first);
  }
  const preferredAgent =
    agentOptions.value.find((item) => item.value === 'statistics') ??
    agentOptions.value[0];
  if (preferredAgent) agentKey.value = preferredAgent.value;
}

function suggestTimeField(table: AgentApi.MetricTable): string {
  const column =
    table.columns.find(
      (item) =>
        item.dataType.includes('timestamp') || item.dataType.includes('date'),
    ) ?? table.columns[0];
  return column?.name ?? '';
}

function onTableChange() {
  const table = selectedTable.value;
  if (!table) return;
  form.dimensions = table.dimensions.join(',');
  form.timeField = suggestTimeField(table);
  form.measure = form.aggregation === 'count' ? '*' : '';
  dimension.value = '';
  preview.value = null;
}

function onAggregationChange(value: AgentApi.Metric['aggregation']) {
  form.aggregation = value;
  form.measure = value === 'count' ? '*' : '';
  preview.value = null;
}

function onGrainChange(value: '' | MetricGrain) {
  grain.value = value;
  if (value) {
    dimension.value = '';
    comparison.value = 'none';
  }
}

function onDimensionChange(value: string) {
  dimension.value = value;
  if (value) {
    grain.value = '';
    comparison.value = 'none';
  }
}

function onDimensionsChange(values: string[]) {
  form.dimensions = values.join(',');
}

function close() {
  modalApi.close();
}

/** 当前步骤只校验本步字段，避免未展示的必填项拦住下一步 */
async function validateStep(fields: string[]): Promise<boolean> {
  try {
    await formRef.value?.validateFields(fields);
    return true;
  } catch {
    message.warning('请检查当前步骤中标红的必填项');
    return false;
  }
}

async function nextStep() {
  if (step.value === 0) {
    const valid = await validateStep(['name', 'key', 'unit', 'sourceTable']);
    if (!valid) return;
    step.value = 1;
    return;
  }
  if (step.value === 1) {
    const valid = await validateStep(['timeField', 'aggregation', 'measure']);
    if (!valid) return;
    step.value = 2;
  }
}

function prevStep() {
  step.value = Math.max(0, step.value - 1);
}

/** 生成提交体；过滤条件 JSON 不合法时给出人话错误 */
function buildPayload(): Partial<AgentApi.Metric> {
  return buildMetricPayload({
    aggregation: form.aggregation,
    dimensions: form.dimensions,
    expression: form.expression,
    filters: form.filters,
    key: form.key,
    measure: form.measure,
    name: form.name,
    sourceTable: form.sourceTable,
    synonyms: form.synonyms,
    timeField: form.timeField,
    unit: form.unit,
  });
}

/** 保存为停用草稿，供试算按 id 执行；已存在草稿则更新 */
async function ensureDraft(): Promise<AgentApi.Metric | null> {
  try {
    const payload = buildPayload();
    loading.value = true;
    draft.value = draft.value
      ? await updateMetric(draft.value.id, {
          ...payload,
          status: 0,
        })
      : await createMetric({ ...payload, status: 0 });
    return draft.value;
  } catch (error) {
    if (!isHandledHttpError(error)) {
      message.error(
        error instanceof Error && error.message
          ? error.message
          : '保存指标草稿失败，请稍后重试',
      );
    }
    return null;
  } finally {
    loading.value = false;
  }
}

/** 任一配置或试算条件变化后，旧结果不再代表当前草稿，必须重新试算 */
watch(
  [
    () => form.aggregation,
    () => form.dimensions,
    () => form.filters,
    () => form.key,
    () => form.measure,
    () => form.name,
    () => form.sourceTable,
    () => form.synonyms,
    () => form.timeField,
    () => form.unit,
    () => range.value,
    () => dimension.value,
    () => grain.value,
    () => comparison.value,
  ],
  () => {
    preview.value = null;
    previewError.value = '';
  },
  { deep: true },
);

async function onPreview() {
  if (previewing.value) return;
  if (!range.value?.[0] || !range.value?.[1]) {
    message.warning('请选择试算时间范围');
    return;
  }
  previewError.value = '';
  preview.value = null;
  const target = draft.value ?? (await ensureDraft());
  if (!target) return;
  previewing.value = true;
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    preview.value = await previewMetric(target.id, {
      from: range.value[0].format('YYYY-MM-DD'),
      to: range.value[1].format('YYYY-MM-DD'),
      ...(dimension.value ? { dimension: dimension.value } : {}),
      ...(grain.value ? { grain: grain.value } : {}),
      ...(comparison.value === 'none' ? {} : { comparison: comparison.value }),
      ...(timezone ? { timezone } : {}),
    });
  } catch (error) {
    previewError.value = extractError(error);
  } finally {
    previewing.value = false;
  }
}

/** 启用指标；可同时生成三条评测用例 */
async function onPublish() {
  if (!draft.value || loading.value) return;
  loading.value = true;
  try {
    await updateMetric(draft.value.id, { status: 1 });
    if (canGenerateEval.value && generateEval.value && agentKey.value) {
      const result = await generateMetricEvalCases(
        draft.value.id,
        agentKey.value,
      );
      message.success(
        result.created > 0
          ? `指标已启用，并生成 ${result.created} 条评测用例`
          : '指标已启用，评测用例已存在',
      );
    } else {
      message.success('指标已启用');
    }
    emit('success');
    modalApi.close();
  } catch (error) {
    if (!isHandledHttpError(error)) {
      message.error('启用指标失败，请稍后重试');
    }
  } finally {
    loading.value = false;
  }
}

function extractError(caught: unknown): string {
  if (caught instanceof Error && caught.message) return caught.message;
  const data = (caught as { response?: { data?: Record<string, unknown> } })
    ?.response?.data;
  const text =
    typeof (data?.error ?? data?.message) === 'string'
      ? String(data?.error ?? data?.message)
      : '';
  return text || '试算请求失败，请稍后重试';
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

const [Modal, modalApi] = useVbenModal({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    reset();
    loadOptions();
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :class="MODAL_WIDTH.lg" title="新增指标">
    <div class="px-4 pb-2">
      <Steps
        :current="step"
        :items="[
          { title: '业务定义' },
          { title: '数据口径' },
          { title: '试算发布' },
        ]"
      />
    </div>

    <Form
      ref="formRef"
      class="mx-4 mt-2"
      :label-col="{ span: 5 }"
      :model="form"
      :wrapper-col="{ span: 18 }"
    >
      <div v-show="step === 0" class="space-y-1">
        <FormItem
          label="指标名"
          name="name"
          :rules="[{ required: true, message: '请填写指标名' }]"
        >
          <Input v-model:value="form.name" placeholder="例如：新增用户数" />
        </FormItem>
        <FormItem
          label="Key"
          name="key"
          :rules="[
            { required: true, message: '请填写 Key' },
            {
              pattern: /^[a-z][a-z0-9_]*$/,
              message: '小写字母开头，仅含小写字母、数字、下划线',
            },
          ]"
        >
          <Input v-model:value="form.key" placeholder="例如：new_users" />
        </FormItem>
        <FormItem
          label="取数表"
          name="sourceTable"
          :rules="[{ required: true, message: '请选择取数表' }]"
        >
          <Select
            v-model:value="form.sourceTable"
            :options="tableOptions"
            placeholder="选择已登记的数据表"
            @change="onTableChange"
          />
        </FormItem>
        <FormItem
          label="单位"
          name="unit"
          :rules="[{ required: true, message: '请填写单位' }]"
        >
          <Input v-model:value="form.unit" placeholder="人 / 次 / 元" />
        </FormItem>
        <FormItem label="同义词">
          <Input
            v-model:value="form.synonyms"
            placeholder="逗号分隔，例如：新用户,注册数"
          />
        </FormItem>
        <Alert
          v-if="selectedTable"
          type="info"
          show-icon
          :message="`${selectedTable.label}：${selectedTable.columns.length} 个字段，可用维度 ${selectedTable.dimensions.join('、') || '无'}；数据范围由 ${selectedTable.scope === 'owned' ? '表内归属列' : '关联用户表'} 自动决定`"
        />
      </div>

      <div v-show="step === 1" class="space-y-1">
        <FormItem
          label="时间字段"
          name="timeField"
          :rules="[{ required: true, message: '请选择时间字段' }]"
        >
          <Select
            v-model:value="form.timeField"
            :options="timeColumnOptions"
            placeholder="选择用于日期筛选的时间字段"
            show-search
          />
        </FormItem>
        <FormItem
          label="聚合方式"
          name="aggregation"
          :rules="[{ required: true, message: '请选择聚合方式' }]"
        >
          <Select
            :options="aggregationOptions"
            :value="form.aggregation"
            @change="onAggregationChange"
          />
        </FormItem>
        <FormItem label="度量列" name="measure">
          <Select
            v-model:value="form.measure"
            :disabled="form.aggregation === 'count'"
            :options="measureOptions"
            placeholder="选择用于聚合的字段"
            show-search
          />
        </FormItem>
        <FormItem label="可用维度">
          <Select
            mode="multiple"
            :options="dimensionOptions"
            :value="splitList(form.dimensions)"
            placeholder="选择可分组维度"
            @change="onDimensionsChange"
          />
        </FormItem>
        <Collapse ghost>
          <CollapsePanel key="advanced" header="高级：过滤条件（一般不用填）">
            <TextArea
              v-model:value="form.filters"
              :rows="4"
              placeholder="JSON 数组，例如 [{&quot;column&quot;:&quot;status&quot;,&quot;op&quot;:&quot;eq&quot;,&quot;value&quot;:0}]"
            />
            <p class="mt-2 text-xs text-muted-foreground">
              过滤条件只作用于取数表自身列，值会被参数化，不拼进 SQL。留空或
              `[]` 表示不过滤。
            </p>
          </CollapsePanel>
        </Collapse>
        <Alert
          v-if="selectedTable"
          type="info"
          show-icon
          message="保存时会校验表、字段与表达式白名单；不通过会逐项提示，不会落库。"
        />
      </div>

      <div v-show="step === 2" class="space-y-3">
        <Alert
          type="info"
          show-icon
          message="先保存为停用草稿并试算，确认有数据、口径正确后再启用；启用时可自动生成总量、分组、趋势三条评测用例。"
        />
        <div class="flex flex-wrap items-center gap-3">
          <DateRangePicker v-model:value="range" class="w-72" />
          <Select
            v-model:value="dimension"
            class="w-40"
            :disabled="Boolean(grain)"
            :options="[{ label: '不分组', value: '' }, ...dimensionOptions]"
            @change="onDimensionChange"
          />
          <Select
            v-model:value="grain"
            class="w-32"
            :disabled="Boolean(dimension)"
            :options="[
              { label: '不拆时间', value: '' },
              { label: '按日', value: 'day' },
              { label: '按周', value: 'week' },
              { label: '按月', value: 'month' },
            ]"
            @change="onGrainChange"
          />
          <Select
            v-model:value="comparison"
            class="w-32"
            :disabled="comparisonDisabled"
            :options="[
              { label: '不对比', value: 'none' },
              { label: '上一周期', value: 'previous_period' },
              { label: '去年同期', value: 'previous_year' },
            ]"
          />
          <Button :loading="previewing" type="primary" @click="onPreview">
            {{ previewing ? '试算中…' : '保存并试算' }}
          </Button>
        </div>

        <Alert
          v-if="previewError"
          type="error"
          show-icon
          :message="previewError"
        />

        <template v-if="preview">
          <Alert
            v-if="preview.suppressedCount > 0"
            type="warning"
            show-icon
            :message="
              preview.note ??
              `${preview.suppressedCount} 个分组因样本不足未展示`
            "
          />
          <Empty
            v-if="emptyPreview"
            description="该时间范围内没有数据，确认口径后再启用"
          />
          <div
            v-else
            class="max-h-64 overflow-auto rounded border border-border"
          >
            <table class="w-full text-xs">
              <thead>
                <tr class="bg-muted">
                  <th
                    v-for="col in preview.columns"
                    :key="col"
                    class="px-3 py-2 text-left font-medium"
                  >
                    {{ col }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, rowIndex) in preview.rows"
                  :key="rowIndex"
                  class="border-t border-border"
                >
                  <td
                    v-for="col in preview.columns"
                    :key="col"
                    class="px-3 py-2 text-muted-foreground"
                  >
                    {{ formatCell(row[col]) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="text-xs text-muted-foreground">
            共 {{ preview.rowCount }} 行<span v-if="preview.suppressedCount > 0">，{{ preview.suppressedCount }} 个分组因样本不足未展示</span>
          </p>
        </template>

        <div
          v-if="canGenerateEval"
          class="flex flex-wrap items-center gap-3 rounded border border-border p-3"
        >
          <Switch v-model:checked="generateEval" />
          <span class="text-sm">启用时生成评测用例</span>
          <Select
            v-model:value="agentKey"
            class="w-72"
            :disabled="!generateEval"
            :options="agentOptions"
            placeholder="选择要挂载的 Agent"
          />
          <Tag v-if="agentKey" color="blue">{{ agentKey }}</Tag>
        </div>

        <div class="flex justify-end gap-2">
          <Button :disabled="!preview || loading" @click="onPublish">
启用指标
</Button>
        </div>
      </div>
    </Form>

    <template #footer>
      <div class="flex justify-between">
        <Button :disabled="step === 0 || loading" @click="prevStep">
上一步
</Button>
        <div class="flex gap-2">
          <Button :disabled="loading" @click="close">取消</Button>
          <Button
            v-if="step < 2"
            :disabled="loading"
            type="primary"
            @click="nextStep"
          >
            下一步
          </Button>
        </div>
      </div>
    </template>
  </Modal>
</template>
