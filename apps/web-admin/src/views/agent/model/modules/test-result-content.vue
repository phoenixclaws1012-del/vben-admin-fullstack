<script lang="ts" setup>
import type { AgentModelTestResult } from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { VbenDescriptions, VbenDescriptionsItem } from '@vben/common-ui';

import { Alert, Tag } from 'antdv-next';

/**
 * 测试连接结果（纯展示）。
 *
 * 请求与状态由页面持有：先开弹窗再请求，结果 / 错误通过 props 回填。
 */
defineProps<{
  error: string;
  result: AgentModelTestResult | null;
  target: AgentApi.Model | null;
  testing: boolean;
}>();
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-sm text-muted-foreground">
      「{{ target?.modelId }}」（{{ target?.key }}）
    </p>
    <div v-if="testing" class="text-sm text-muted-foreground">
      正在请求供应商 /models，超时 5 秒自动终止…
    </div>
    <Alert v-if="error" show-icon :message="error" type="error" />
    <VbenDescriptions
      v-if="result"
      :column="{ sm: 1, xs: 1 }"
      bordered
      size="small"
    >
      <VbenDescriptionsItem label="连通状态">
        <Tag :color="result.ok ? 'green' : 'red'">
          {{ result.ok ? '连通成功' : '连接失败' }}
        </Tag>
      </VbenDescriptionsItem>
      <VbenDescriptionsItem label="耗时">
        <span class="font-mono text-xs">{{ result.latencyMs }} ms</span>
      </VbenDescriptionsItem>
      <VbenDescriptionsItem label="模型条数">
        {{ result.modelCount }}
      </VbenDescriptionsItem>
      <VbenDescriptionsItem label="探测方式">
        {{
          result.mode === 'chat'
            ? '最小对话探测（/models 不可用）'
            : '模型列表（/models）'
        }}
      </VbenDescriptionsItem>
      <VbenDescriptionsItem v-if="!result.ok && result.error" label="错误文案">
        <span class="text-destructive">{{ result.error }}</span>
      </VbenDescriptionsItem>
    </VbenDescriptions>
  </div>
</template>
