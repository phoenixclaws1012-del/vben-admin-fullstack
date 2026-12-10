<script lang="ts" setup>
import type { AgentArtifact } from '@vben/contracts';

import { computed } from 'vue';

import { Button } from 'antdv-next';

import { getKnowledgeDocument } from '#/api/agent';
import { message } from '#/utils/message';

type Citation = Extract<AgentArtifact, { type: 'citation' }>;

const props = defineProps<{ citations: Citation[] }>();

const items = computed(() => {
  const seen = new Set<string>();
  return props.citations.filter((item) => {
    if (seen.has(item.chunkId)) return false;
    seen.add(item.chunkId);
    return true;
  });
});

function pageLabel(item: Citation) {
  if (item.pageFrom && item.pageTo && item.pageFrom !== item.pageTo) {
    return `第 ${item.pageFrom}–${item.pageTo} 页`;
  }
  if (item.pageFrom) return `第 ${item.pageFrom} 页`;
  return '';
}

/** 引用回到原文；原文文件不可用时明确提示，不假装已打开 */
async function openOriginal(item: Citation) {
  if (!item.documentId) {
    message.info('该引用没有关联原始文档');
    return;
  }
  try {
    const doc = await getKnowledgeDocument(item.documentId);
    if (doc.fileUrl) {
      window.open(doc.fileUrl, '_blank');
    } else {
      message.info('原始文件已不可用');
    }
  } catch {
    message.warning('没有权限打开该文档或文档已删除');
  }
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-for="item in items"
      :key="item.chunkId"
      class="rounded-md border border-blue-100 bg-blue-50/60 p-3"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="truncate font-medium text-gray-800">
            {{ item.docTitle }}
          </p>
          <p
            v-if="item.headingPath || pageLabel(item)"
            class="mt-0.5 text-xs text-gray-500"
          >
            {{ item.headingPath || '正文' }}
            <span v-if="pageLabel(item)"> · {{ pageLabel(item) }}</span>
          </p>
        </div>
        <Button size="small" type="link" @click="openOriginal(item)">
          打开原文
        </Button>
      </div>
      <p v-if="item.snippet" class="mt-2 line-clamp-3 text-xs text-gray-600">
        {{ item.snippet }}
      </p>
    </div>
  </div>
</template>
