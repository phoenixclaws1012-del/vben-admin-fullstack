<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import { generateMetricEvalCases } from '#/api/agent';
import { message } from '#/utils/message';
import { isHandledHttpError } from '#/utils/request-error';

import { DRAWER_WIDTH } from '../../shared/layout';
import { enabledMeta } from '../../shared/status';
import { metricBusinessLabel, metricLabel } from '../model';

/**
 * 指标详情：业务定义、技术映射与质量信息分开展示。
 *
 * 技术字段只读；真正的修改走编辑弹窗，避免在详情页误改口径。
 */
const emit = defineEmits<{ generated: [] }>();
const detail = ref<AgentApi.Metric | null>(null);
const usageCount = ref(0);
const generating = ref(false);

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
  },
});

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
{{
              item
            }}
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
{{
              item
            }}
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
    </div>
  </Drawer>
</template>
