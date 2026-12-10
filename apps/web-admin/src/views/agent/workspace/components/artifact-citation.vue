<script lang="ts" setup>
import type { AgentArtifact } from '@vben/contracts';

import { computed, ref } from 'vue';

import { Button } from 'antdv-next';

import DocumentPreview from '#/components/document-preview.vue';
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

const previewRef = ref<InstanceType<typeof DocumentPreview>>();

/**
 * 引用定位回原文切片。
 *
 * 用抽屉展示切片并高亮命中块；不再跳出后台去打开上传目录里的裸文件。
 *
 * @param item 引用
 */
function openOriginal(item: Citation) {
  if (!item.documentId) {
    message.info('该引用没有关联原始文档');
    return;
  }
  previewRef.value?.show(item.documentId, item.chunkId);
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-for="item in items"
      :key="item.chunkId"
      class="rounded-md border border-border bg-muted p-3"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="truncate font-medium text-foreground">
            {{ item.docTitle }}
          </p>
          <p
            v-if="item.headingPath || pageLabel(item)"
            class="mt-0.5 text-xs text-muted-foreground"
          >
            {{ item.headingPath || '正文' }}
            <span v-if="pageLabel(item)"> · {{ pageLabel(item) }}</span>
          </p>
        </div>
        <Button shrink-0 size="small" type="link" @click="openOriginal(item)">
          打开原文
        </Button>
      </div>
      <p
        v-if="item.snippet"
        class="mt-2 line-clamp-3 break-words text-xs text-muted-foreground"
      >
        {{ item.snippet }}
      </p>
    </div>
    <DocumentPreview ref="previewRef" />
  </div>
</template>
