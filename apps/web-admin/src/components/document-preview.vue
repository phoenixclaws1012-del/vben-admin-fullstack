<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { nextTick, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Empty, Spin, Tag } from 'antdv-next';

import { getKnowledgeChunks, getKnowledgeDocument } from '#/api/agent';

/**
 * 知识库文档预览抽屉。
 *
 * 不再用 `window.open` 打开上传目录里的裸文件：那样会跳出后台框架、
 * 落地成一个纯文本下载页，而且 PDF/DOCX 浏览器也无法直接看。
 * 这里展示真正参与检索的切片，和引用指向的内容完全一致。
 */
type PreviewTarget = { chunkId?: string; documentId: string };

const loading = ref(false);
const failed = ref(false);
const doc = ref<null | {
  aclScope: string;
  fileUrl: null | string;
  status: string;
  title: string;
  version: number;
}>(null);
const chunks = ref<AgentApi.KnowledgeChunk[]>([]);
const activeChunk = ref<null | string>(null);
const listRef = ref<HTMLElement | null>(null);

const [Drawer, drawerApi] = useVbenDrawer<PreviewTarget>({
  footer: false,
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const target = drawerApi.getData();
    if (!target?.documentId) return;
    doc.value = null;
    chunks.value = [];
    failed.value = false;
    activeChunk.value = target.chunkId ?? null;
    loading.value = true;
    try {
      const [detail, list] = await Promise.all([
        getKnowledgeDocument(target.documentId),
        getKnowledgeChunks(target.documentId),
      ]);
      doc.value = detail;
      chunks.value = list;
      await nextTick();
      if (target.chunkId) {
        const active = listRef.value?.querySelector<HTMLElement>(
          `[data-chunk="${target.chunkId}"]`,
        );
        active?.scrollIntoView({ block: 'center' });
      }
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  },
});

/**
 * 打开预览。
 *
 * @param documentId 文档 ID
 * @param chunkId 需要定位的切片 ID
 */
function show(documentId: string, chunkId?: string) {
  drawerApi.setData({ chunkId, documentId }).open();
}

defineExpose({ show });

function statusLabel(status?: null | string) {
  if (status === 'ready') return '已就绪';
  if (status === 'parsing') return '解析中';
  if (status === 'failed') return '解析失败';
  return '排队中';
}

function aclLabel(scope?: null | string) {
  if (!scope || scope === 'all') return '公开';
  return scope.replaceAll('dept:', '部门 ').replaceAll('role:', '角色 ');
}

function pageLabel(item: AgentApi.KnowledgeChunk) {
  if (item.pageFrom && item.pageTo && item.pageFrom !== item.pageTo) {
    return `第 ${item.pageFrom}–${item.pageTo} 页`;
  }
  if (item.pageFrom) return `第 ${item.pageFrom} 页`;
  return '';
}
</script>

<template>
  <Drawer class="w-[720px] max-w-[94vw]" title="文档内容">
    <div ref="listRef" class="p-4">
      <Spin v-if="loading" class="flex justify-center py-10" />
      <Empty
        v-else-if="failed"
        description="无法读取该文档，可能已删除或没有权限"
      />
      <template v-else-if="doc">
        <div class="mb-4 rounded-md border p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium">{{ doc.title }}</span>
            <Tag :color="doc.status === 'ready' ? 'green' : 'orange'">
              {{ statusLabel(doc.status) }}
            </Tag>
          </div>
          <div class="mt-1 text-xs text-foreground/50">
            版本 v{{ doc.version }} · {{ aclLabel(doc.aclScope) }} ·
            {{ chunks.length }} 个切片
          </div>
        </div>

        <p
          v-if="chunks.length === 0"
          class="py-8 text-center text-sm text-foreground/60"
        >
          该文档还没有切片，解析完成后才有内容。
        </p>

        <div class="space-y-2">
          <div
            v-for="item in chunks"
            :key="item.chunkId"
            :data-chunk="item.chunkId"
            class="rounded-md border p-3 transition-colors"
            :class="
              activeChunk === item.chunkId
                ? 'border-blue-400 bg-blue-50/60'
                : 'border-border'
            "
          >
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="text-foreground/60">
                #{{ item.seq }} {{ item.headingPath || '正文' }}
                <template v-if="pageLabel(item)">
                  · {{ pageLabel(item) }}</template>
              </span>
              <span class="shrink-0 text-foreground/40">
                {{ item.tokenCount }} token
              </span>
            </div>
            <p class="mt-2 whitespace-pre-wrap text-sm text-foreground/80">
              {{ item.content }}
            </p>
          </div>
        </div>
      </template>
    </div>
  </Drawer>
</template>
