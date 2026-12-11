<script lang="ts" setup>
import { MessageSquareCode } from '@vben/icons';

/**
 * 工作台空态。
 *
 * 不使用裸 Empty：主色浅底圆角图标 + 标题 + 说明 + 与当前 Agent 能力对齐的
 * 快捷提问卡片。卡片文案对应已接入的工具（指标检索 / 口径说明 / 知识检索），
 * 不编造未接入的能力。
 */
const emit = defineEmits<{
  select: [prompt: string];
}>();

/** 快捷提问：按统计助手已接入的工具能力拟定 */
const prompts = [
  {
    hint: '指标对比 · 图表',
    text: '各部门本月新增用户数对比，并生成图表',
  },
  {
    hint: '指标口径',
    text: '说明「登录次数」指标的统计口径',
  },
  {
    hint: '知识检索',
    text: '检索报销审批相关的制度规定',
  },
];

function choose(text: string) {
  emit('select', text);
}
</script>

<template>
  <div
    class="flex h-full flex-col items-center justify-center gap-5 px-6 py-10 text-center"
  >
    <div
      class="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"
    >
      <MessageSquareCode class="size-7" />
    </div>

    <div class="space-y-2">
      <h2 class="text-lg font-semibold text-foreground">开始一次业务对话</h2>
      <p class="mx-auto max-w-md text-sm text-muted-foreground">
        统计助手可回答指标、趋势、分组对比与制度资料类问题；其余问题由工作台按能力路由到对应
        Agent。
      </p>
    </div>

    <div class="grid w-full max-w-md gap-3">
      <button
        v-for="prompt in prompts"
        :key="prompt.text"
        class="rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted"
        type="button"
        @click="choose(prompt.text)"
      >
        <span class="block text-xs text-muted-foreground">{{
          prompt.hint
        }}</span>
        <span class="mt-1 block text-sm text-foreground">{{
          prompt.text
        }}</span>
      </button>
    </div>
  </div>
</template>
