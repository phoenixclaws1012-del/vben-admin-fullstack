<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Button, Input, Spin, Tag } from 'antdv-next';

import { searchKnowledge } from '#/api/agent';
import { message } from '#/utils/message';

import { MODAL_WIDTH } from '../../shared/layout';

/**
 * 检索测试。
 *
 * 直接调用线上检索服务，方便上传文档后确认能不能被召回，
 * 不做任何兜底补全，空召回就是没找到。
 */
const query = ref('');
const loading = ref(false);
const searched = ref(false);
const hits = ref<AgentApi.KnowledgeHit[]>([]);

const [Modal] = useVbenModal({
  footer: false,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    query.value = '';
    hits.value = [];
    searched.value = false;
  },
});

async function onSearch() {
  const value = query.value.trim();
  if (!value) {
    message.warning('请输入要检索的问题');
    return;
  }
  loading.value = true;
  try {
    const result = await searchKnowledge(value, 5);
    hits.value = result.items;
    searched.value = true;
  } finally {
    loading.value = false;
  }
}

function onEnter(event: KeyboardEvent) {
  if (event.key === 'Enter') void onSearch();
}

function scoreText(item: AgentApi.KnowledgeHit) {
  // 后端可能把 numeric 字段序列化成字符串，统一转成数字再格式化
  const vector =
    item.vectorScore === null || item.vectorScore === undefined
      ? '—'
      : Number(item.vectorScore).toFixed(3);
  return `融合 ${Number(item.score).toFixed(4)} · 向量 ${vector}`;
}
</script>

<template>
  <Modal :class="MODAL_WIDTH.md" title="检索测试">
    <div class="mx-4">
      <div class="flex items-center gap-2">
        <Input
          v-model:value="query"
          allow-clear
          placeholder="输入一个制度类问题，例如：公司年假有几天？"
          @keydown="onEnter"
        />
        <Button :loading="loading" type="primary" @click="onSearch">
          检索
        </Button>
      </div>
      <p class="mt-2 text-xs text-muted-foreground">
        只返回当前账号可见、且状态为「就绪」的文档切片；低于相似度阈值的向量结果不计入。
      </p>

      <Spin :spinning="loading">
        <div class="mt-3 max-h-[420px] space-y-2 overflow-y-auto">
          <p
            v-if="searched && hits.length === 0"
            class="py-6 text-center text-sm text-muted-foreground"
          >
            没有召回任何切片，说明知识库里没有相关内容。
          </p>
          <div
            v-for="item in hits"
            :key="item.chunkId"
            class="rounded-md border border-border bg-card p-3"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="min-w-0 truncate font-medium">{{
                item.docTitle
              }}</span>
              <Tag color="default" class="shrink-0">
                <span class="max-w-40 truncate">{{ item.chunkId }}</span>
              </Tag>
            </div>
            <div class="mt-1 break-all text-xs text-muted-foreground">
              {{ item.headingPath || '正文' }} · {{ scoreText(item) }} ·
              {{ item.tokenCount }} token
            </div>
            <p
              class="mt-2 whitespace-pre-wrap break-words text-sm text-foreground"
            >
              {{ item.content }}
            </p>
          </div>
        </div>
      </Spin>
    </div>
  </Modal>
</template>
