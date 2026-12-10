<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed, nextTick, onBeforeUnmount, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Button, Empty, Spin, Tag } from 'antdv-next';

import {
  getKnowledgeChunks,
  getKnowledgeDocument,
  getKnowledgeSource,
  getKnowledgeSourceBlob,
} from '#/api/agent';

/**
 * 知识库文档预览抽屉。
 *
 * 两个视图各管一件事：
 * - 原文：用户上传的那份文件本身（Markdown 读原文、Word 转纯文本、PDF 内嵌），
 *   用来核对「我传的是不是这份」；
 * - 切片：真正参与检索的内容，引用指向的就是它们，用来核对「为什么答成这样」。
 *
 * 不再用 `window.open` 打开上传目录里的裸文件：那样会跳出后台框架、
 * 落地成一个纯文本下载页，而且 PDF/DOCX 浏览器也无法直接看。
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
const source = ref<AgentApi.KnowledgeSource | null>(null);
const sourceError = ref('');
const pdfUrl = ref<null | string>(null);
const activeChunk = ref<null | string>(null);
const activeTab = ref<'chunks' | 'source'>('source');
const listRef = ref<HTMLElement | null>(null);

const [Drawer, drawerApi] = useVbenDrawer<PreviewTarget>({
  footer: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      releasePdf();
      return;
    }
    const target = drawerApi.getData();
    if (!target?.documentId) return;
    doc.value = null;
    chunks.value = [];
    source.value = null;
    sourceError.value = '';
    failed.value = false;
    pdfUrl.value = null;
    activeChunk.value = target.chunkId ?? null;
    // 从引用点进来先看切片（要定位高亮），主动打开就先看原件。
    activeTab.value = target.chunkId ? 'chunks' : 'source';
    loading.value = true;
    try {
      const [detail, list] = await Promise.all([
        getKnowledgeDocument(target.documentId),
        getKnowledgeChunks(target.documentId),
      ]);
      doc.value = detail;
      chunks.value = list;
      await loadSource(target.documentId);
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

const sourceTip = computed(() => {
  if (!source.value) return '';
  if (source.value.kind === 'docx') {
    return 'Word 原件已转为纯文本预览，版式与图片以下载的原件为准。';
  }
  return '';
});

async function loadSource(documentId: string) {
  try {
    const info = await getKnowledgeSource(documentId);
    source.value = info;
    if (info.kind === 'pdf') {
      const blob = await getKnowledgeSourceBlob(documentId);
      pdfUrl.value = URL.createObjectURL(toBlob(blob, info.mime));
    }
  } catch {
    sourceError.value = '原件读取失败，可能文件已丢失或没有权限';
  }
}

/**
 * 统一 blob 形态：不同请求配置下可能直接给 Blob，也可能包一层 data。
 *
 * @param raw 接口返回
 * @param mime 文件类型
 */
function toBlob(raw: unknown, mime: string): Blob {
  if (raw instanceof Blob) return raw;
  const maybe = raw as { data?: unknown };
  if (maybe?.data instanceof Blob) return maybe.data;
  return new Blob([raw as BlobPart], {
    type: mime || 'application/octet-stream',
  });
}

/** 下载原件 */
async function download() {
  const target = drawerApi.getData();
  if (!target?.documentId || !source.value) return;
  const blob = await getKnowledgeSourceBlob(target.documentId);
  const url = URL.createObjectURL(
    toBlob(blob, source.value.mime || 'application/octet-stream'),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = source.value.fileName || 'document';
  link.click();
  URL.revokeObjectURL(url);
}

function releasePdf() {
  if (pdfUrl.value) {
    URL.revokeObjectURL(pdfUrl.value);
    pdfUrl.value = null;
  }
}

onBeforeUnmount(releasePdf);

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

function sizeLabel(size?: number) {
  if (!size) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}
</script>

<template>
  <Drawer class="w-[760px] max-w-[94vw]" title="文档内容">
    <div ref="listRef" class="p-4">
      <Spin v-if="loading" class="flex justify-center py-10" />
      <Empty
        v-else-if="failed"
        description="无法读取该文档，可能已删除或没有权限"
      />
      <template v-else-if="doc">
        <div class="mb-3 rounded-md border p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium">{{ doc.title }}</span>
            <Tag :color="doc.status === 'ready' ? 'green' : 'orange'">
              {{ statusLabel(doc.status) }}
            </Tag>
          </div>
          <div class="mt-1 text-xs text-foreground/50">
            版本 v{{ doc.version }} · {{ aclLabel(doc.aclScope) }} ·
            {{ chunks.length }} 个切片
            <template v-if="source">
              · 原件 {{ source.fileName }}
              <template v-if="sizeLabel(source.size)">
                （{{ sizeLabel(source.size) }}）
              </template>
            </template>
          </div>
          <div class="mt-1">
            <Button
              :disabled="!source"
              size="small"
              type="link"
              @click="download"
            >
              下载原件
            </Button>
          </div>
        </div>

        <div class="mb-3 flex items-center gap-1 border-b">
          <button
            class="cursor-pointer border-b-2 px-3 py-1.5 text-sm transition-colors"
            :class="
              activeTab === 'source'
                ? 'border-primary font-medium text-primary'
                : 'border-transparent text-foreground/60 hover:text-foreground'
            "
            type="button"
            @click="activeTab = 'source'"
          >
            原文
          </button>
          <button
            class="cursor-pointer border-b-2 px-3 py-1.5 text-sm transition-colors"
            :class="
              activeTab === 'chunks'
                ? 'border-primary font-medium text-primary'
                : 'border-transparent text-foreground/60 hover:text-foreground'
            "
            type="button"
            @click="activeTab = 'chunks'"
          >
            切片 {{ chunks.length }}
          </button>
        </div>

        <div v-show="activeTab === 'source'">
          <Empty v-if="sourceError" :description="sourceError" />
          <p
            v-else-if="!source"
            class="py-8 text-center text-sm text-foreground/60"
          >
            该文档没有保留原件。
          </p>
          <template v-else>
            <p
              v-if="sourceTip"
              class="mb-2 rounded-md bg-amber-50/70 px-3 py-2 text-xs text-amber-700"
            >
              {{ sourceTip }}
            </p>
            <iframe
              v-if="source.kind === 'pdf' && pdfUrl"
              :src="pdfUrl"
              class="h-[70vh] w-full rounded-md border"
              title="PDF 原件"
            ></iframe>
            <pre
              v-else-if="source.text"
              class="max-h-[70vh] overflow-auto rounded-md border bg-foreground/[0.02] p-3 font-sans text-sm leading-6 whitespace-pre-wrap break-words text-foreground/80"
              >{{ source.text }}</pre>
            <p v-else class="py-8 text-center text-sm text-foreground/60">
              无法预览该格式，请下载原件查看。
            </p>
          </template>
        </div>

        <div v-show="activeTab === 'chunks'">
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
        </div>
      </template>
    </div>
  </Drawer>
</template>
