<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Modal as AntModal, Button, Tag } from 'antdv-next';

import {
  generateMetricEvalCases,
  getMetricRevisions,
  rollbackMetric,
} from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { DRAWER_WIDTH } from '../../shared/layout';
import { enabledMeta } from '../../shared/status';
import { FIELD_LABELS } from '../data';
import { metricBusinessLabel, metricLabel } from '../model';

/**
 * 指标详情：业务定义、技术映射与质量信息分开展示。
 *
 * 技术字段只读；真正的修改走编辑弹窗，避免在详情页误改口径。
 */
const emit = defineEmits<{ generated: []; updated: [] }>();
const detail = ref<AgentApi.Metric | null>(null);
const usageCount = ref(0);
const generating = ref(false);
const revisions = ref<AgentApi.MetricRevision[]>([]);
const revisionsLoading = ref(false);
const rollingBack = ref(false);

const aggregationLabel = computed(() => {
  const value = detail.value?.aggregation;
  const map: Record<string, string> = {
    avg: '平均值',
    count: '记录数',
    count_distinct: '去重计数',
    custom: '自定义表达式',
    max: '最大值',
    min: '最小值',
    sum: '求和',
  };
  return value ? (map[value] ?? value) : '—';
});

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Metric>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    detail.value = drawerApi.getData() ?? null;
    usageCount.value = 0;
    revisions.value = [];
    if (detail.value) void loadRevisions(detail.value.id);
  },
});

async function loadRevisions(id: string) {
  revisionsLoading.value = true;
  try {
    revisions.value = await getMetricRevisions(id);
  } catch {
    revisions.value = [];
  } finally {
    revisionsLoading.value = false;
  }
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function actionLabel(action: string) {
  const labels: Record<string, string> = {
    create: '创建',
    import: '导入',
    rollback: '回滚',
    seed: '初始登记',
    update: '更新',
  };
  return labels[action] ?? action;
}

function fieldLabel(field: string) {
  return FIELD_LABELS[field] ?? field;
}

async function onRollback(version: number) {
  const metric = detail.value;
  if (!metric || rollingBack.value) return;
  const target = revisions.value.find((item) => item.version === version);
  AntModal.confirm({
    content: `将复制 v${version} 的口径并生成新版本；${
      target?.diffFromCurrent.length
        ? `本次会变更：${target.diffFromCurrent.map(fieldLabel).join('、')}。`
        : ''
    }历史版本不会被覆盖。`,
    okText: '确认回滚',
    onOk: async () => {
      rollingBack.value = true;
      try {
        const updated = await rollbackMetric(metric.id, version);
        detail.value = {
          ...updated,
          evalCaseCount: metric.evalCaseCount ?? 0,
        };
        await loadRevisions(updated.id);
        message.success(`已回滚到 v${version}，并生成 v${updated.version}`);
        emit('updated');
      } catch (error) {
        if (!isHandledHttpError(error)) message.error('回滚失败');
      } finally {
        rollingBack.value = false;
      }
    },
    title: '回滚指标版本',
  });
}

async function onGenerate() {
  if (!detail.value || generating.value) return;
  generating.value = true;
  try {
    const result = await generateMetricEvalCases(detail.value.id, 'statistics');
    detail.value = {
      ...detail.value,
      evalCaseCount: (detail.value.evalCaseCount ?? 0) + result.created,
    };
    message.success(
      result.created > 0
        ? `已生成 ${result.created} 条评测用例`
        : '相同评测用例已存在，未重复创建',
    );
    emit('generated');
  } catch (error) {
    if (!isHandledHttpError(error)) {
      message.error('生成评测用例失败');
    }
  } finally {
    generating.value = false;
  }
}

function open(row: AgentApi.Metric, usage = 0) {
  usageCount.value = usage;
  drawerApi.setData(row).open();
}

defineExpose({ open });
</script>

<template>
  <Drawer :class="DRAWER_WIDTH.md" :footer="false" title="指标详情">
    <div class="space-y-4 p-4 text-sm">
      <section class="space-y-2">
        <h3 class="text-sm font-medium">业务定义</h3>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <span class="text-muted-foreground">指标名：</span>{{ detail?.name }}
          </div>
          <div>
            <span class="text-muted-foreground">Key：</span>{{ detail?.key }}
          </div>
          <div>
            <span class="text-muted-foreground">单位：</span>{{ detail?.unit || '无' }}
          </div>
          <div>
            <span class="text-muted-foreground">状态：</span>
            <Tag v-if="detail" :color="enabledMeta(detail.status).tag">
              {{ enabledMeta(detail.status).label }}
            </Tag>
          </div>
          <div class="col-span-2">
            <span class="text-muted-foreground">业务口径：</span>
            {{ detail ? metricBusinessLabel(detail) : '—' }}
          </div>
          <div class="col-span-2 flex flex-wrap gap-1">
            <span class="text-muted-foreground">同义词：</span>
            <Tag v-for="item in detail?.synonyms ?? []" :key="item">
              {{ item }}
            </Tag>
            <span v-if="!detail?.synonyms?.length" class="text-muted-foreground">无</span>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-medium">技术映射</h3>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <span class="text-muted-foreground">取数表：</span>{{ detail?.sourceTable }}
          </div>
          <div>
            <span class="text-muted-foreground">时间字段：</span>{{ detail?.timeField }}
          </div>
          <div>
            <span class="text-muted-foreground">聚合方式：</span>{{ aggregationLabel }}
          </div>
          <div>
            <span class="text-muted-foreground">度量列：</span>{{ detail?.measure || '—' }}
          </div>
          <div class="col-span-2">
            <span class="text-muted-foreground">表达式：</span>
            <code class="break-all text-xs">{{
              detail ? metricLabel(detail) : '—'
            }}</code>
          </div>
          <div class="col-span-2 flex flex-wrap gap-1">
            <span class="text-muted-foreground">维度：</span>
            <Tag v-for="item in detail?.dimensions ?? []" :key="item">
              {{ item }}
            </Tag>
            <span
              v-if="!detail?.dimensions?.length"
              class="text-muted-foreground"
              >无</span>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-medium">质量与使用</h3>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <span class="text-muted-foreground">近 7 天调用：</span>{{ usageCount }} 次
          </div>
          <div>
            <span class="text-muted-foreground">评测引用：</span>{{ detail?.evalCaseCount ?? 0 }} 条
          </div>
        </div>
        <div class="flex items-center justify-between gap-3">
          <p class="text-xs text-muted-foreground">
            指标被评测用例引用时不能删除，只能停用；口径变更后请重新试算并跑评测。
          </p>
          <Button
            :loading="generating"
            size="small"
            type="primary"
            @click="onGenerate"
          >
            生成评测
          </Button>
        </div>
      </section>

      <section class="space-y-2">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-medium">版本历史</h3>
          <span class="text-xs text-muted-foreground">
            当前 v{{ detail?.version ?? 1 }}
          </span>
        </div>
        <div v-if="revisionsLoading" class="text-xs text-muted-foreground">
          加载版本中…
        </div>
        <div
          v-else-if="revisions.length === 0"
          class="text-xs text-muted-foreground"
        >
          暂无版本记录
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="item in revisions"
            :key="item.id"
            class="rounded-md border border-border/60 p-2.5"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <Tag
                  :color="item.version === detail?.version ? 'blue' : 'default'"
                >
                  v{{ item.version }}
                </Tag>
                <span class="text-xs font-medium">{{
                  actionLabel(item.action)
                }}</span>
                <span
                  v-if="item.sourceVersion"
                  class="text-xs text-muted-foreground"
                >
                  来自 v{{ item.sourceVersion }}
                </span>
              </div>
              <Button
                v-if="item.version !== detail?.version"
                :loading="rollingBack"
                size="small"
                type="link"
                @click="onRollback(item.version)"
              >
                回滚
              </Button>
            </div>
            <div class="mt-1 text-xs text-muted-foreground">
              {{ formatTime(item.createdAt) }}
              <span v-if="item.operatorName"> · {{ item.operatorName }}</span>
            </div>
            <div v-if="item.changeNote" class="mt-1 text-xs">
              {{ item.changeNote }}
            </div>
            <div
              v-if="item.changedFields.length"
              class="mt-1 flex flex-wrap gap-1"
            >
              <Tag v-for="field in item.changedFields" :key="field">
                {{ fieldLabel(field) }}
              </Tag>
            </div>
          </div>
        </div>
      </section>
    </div>
  </Drawer>
</template>
