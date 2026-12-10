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

import { DRAWER_WIDTH } from '../../shared/layout';
import { KNOWLEDGE_STATUS_META, unknownMeta } from '../../shared/status';

/**
 * 知识库文档详情抽屉。
 *
 * 回答「这份文档从哪来、谁能看、解析得怎么样」：
 * - 来源：sourceType、原件文件名、大小、格式；
 * - 范围：aclScope；版本：version；切片统计：chunkCount；
 * - 状态与失败原因：lastError 直接展示完整文本，不再只挂悬浮 title；
 * - 原文/切片两个页签，页面内核对上传内容与实际参与检索的片段。
 *
 * 详情接口不返回 sourceType/chunkCount/lastError，这些字段以列表行数据为种子，
 * 打开抽屉后用详情接口覆盖状态、版本、可见范围等字段；接口没给的字段不编造。
 */
type Seed = AgentApi.KnowledgeDocument;

const loading = ref(false);
const failed = ref(false);
const doc = ref<null | Seed>(null);
const chunks = ref<AgentApi.KnowledgeChunk[]>([]);
const source = ref<AgentApi.KnowledgeSource | null>(null);
const sourceError = ref('');
const pdfUrl = ref<null | string>(null);
const activeTab = ref<'chunks' | 'source'>('source');
const activeChunk = ref<null | string>(null);

const [Drawer, drawerApi] = useVbenDrawer<Seed>({
  footer: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      releasePdf();
      return;
    }
    const seed = drawerApi.getData();
    if (!seed?.id) return;
    doc.value = null;
    chunks.value = [];
    source.value = null;
    sourceError.value = '';
    failed.value = false;
    pdfUrl.value = null;
    activeChunk.value = null;
    activeTab.value = 'source';
    loading.value = true;
    try {
      const [detail, list] = await Promise.all([
        getKnowledgeDocument(seed.id),
        getKnowledgeChunks(seed.id),
      ]);
      // 详情接口字段子集，合并列表行种子，保留 lastError/sourceType/chunkCount
      doc.value = { ...seed, ...detail } as Seed;
      chunks.value = list;
      await loadSource(seed.id);
      await nextTick();
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  },
});

/**
 * 打开详情抽屉。
 *
 * @param row 列表行数据，作为字段种子传入
 */
function show(row: Seed) {
  drawerApi.setData(row).open();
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
  const target = doc.value;
  if (!target || !source.value) return;
  const blob = await getKnowledgeSourceBlob(target.id);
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

function statusMeta(status?: null | string) {
  return status
    ? (KNOWLEDGE_STATUS_META[status as keyof typeof KNOWLEDGE_STATUS_META] ??
        unknownMeta(status))
    : unknownMeta('');
}

function sourceTypeLabel(type?: null | string) {
  if (!type) return '—';
  if (type === 'upload') return '本地上传';
  return type;
}

const kindLabelMap: Record<string, string> = {
  docx: 'Word 文档',
  pdf: 'PDF',
  text: '文本',
};

function kindLabel(kind?: null | string) {
  return (kind && kindLabelMap[kind]) || kind || '—';
}

function aclLabel(scope?: null | string) {
  if (!scope || scope === 'all') return '公开';
  return scope
    .split(',')
    .map((item) => {
      if (item.startsWith('dept:')) return `部门 ${item.slice(5)}`;
      if (item.startsWith('role:')) return `角色 ${item.slice(5)}`;
      return item;
    })
    .join('、');
}

function pageLabel(item: AgentApi.KnowledgeChunk) {
  if (item.pageFrom && item.pageTo && item.pageFrom !== item.pageTo) {
    return `第 ${item.pageFrom}–${item.pageTo} 页`;
  }
  if (item.pageFrom) return `第 ${item.pageFrom} 页`;
  return '';
}

function sizeLabel(size?: number) {
  if (!size) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(value?: null | string) {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}
</script>

<template>
  <Drawer :class="DRAWER_WIDTH.lg" title="文档详情">
    <div class="p-4">
      <Spin v-if="loading" class="flex justify-center py-10" />
      <Empty
        v-else-if="failed"
        description="无法读取该文档，可能已删除或没有权限"
      />
      <template v-else-if="doc">
        <div class="mb-3 rounded-md border border-border bg-card p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="min-w-0 font-medium">{{ doc.title }}</span>
            <Tag :color="statusMeta(doc.status).tag">
              {{ statusMeta(doc.status).label }}
            </Tag>
          </div>

          <div
            v-if="doc.lastError"
            class="mt-2 rounded-md border border-destructive/30 bg-destructive/10 p-2"
          >
            <div class="text-xs font-medium text-destructive">失败原因</div>
            <pre
              class="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words text-sm text-destructive"
              >{{ doc.lastError }}</pre>
          </div>

          <div
            class="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2"
          >
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">来源类型</span>
              <span class="min-w-0 break-words">{{
                sourceTypeLabel(doc.sourceType)
              }}</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">原件文件</span>
              <span class="min-w-0 truncate">{{
                source?.fileName ?? '—'
              }}</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">文件大小</span>
              <span class="min-w-0 break-words">{{
                sizeLabel(source?.size)
              }}</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">文件格式</span>
              <span class="min-w-0 break-words">{{
                kindLabel(source?.kind)
              }}</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">可见范围</span>
              <span class="min-w-0 break-words">{{
                aclLabel(doc.aclScope)
              }}</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">版本</span>
              <span class="min-w-0 break-words">v{{ doc.version }}</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">切片数量</span>
              <span class="min-w-0 break-words">{{ doc.chunkCount ?? chunks.length }} 个</span>
            </div>
            <div class="flex min-w-0 gap-2">
              <span class="shrink-0 text-muted-foreground">更新时间</span>
              <span class="min-w-0 break-words">{{
                formatTime(doc.updatedAt)
              }}</span>
            </div>
          </div>

          <div class="mt-2">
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

        <div class="mb-3 flex items-center gap-1 border-b border-border">
          <button
            class="cursor-pointer border-b-2 px-3 py-1.5 text-sm transition-colors"
            :class="
              activeTab === 'source'
                ? 'border-primary font-medium text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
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
                : 'border-transparent text-muted-foreground hover:text-foreground'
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
            class="py-8 text-center text-sm text-muted-foreground"
          >
            该文档没有保留原件。
          </p>
          <template v-else>
            <p
              v-if="sourceTip"
              class="mb-2 rounded-md bg-warning/10 px-3 py-2 text-xs text-warning"
            >
              {{ sourceTip }}
            </p>
            <iframe
              v-if="source.kind === 'pdf' && pdfUrl"
              :src="pdfUrl"
              class="h-[70vh] w-full rounded-md border border-border"
              title="PDF 原件"
            ></iframe>
            <pre
              v-else-if="source.text"
              class="max-h-[70vh] overflow-auto rounded-md border border-border bg-muted p-3 font-sans text-sm leading-6 whitespace-pre-wrap break-words text-foreground"
              >{{ source.text }}</pre>
            <p v-else class="py-8 text-center text-sm text-muted-foreground">
              无法预览该格式，请下载原件查看。
            </p>
          </template>
        </div>

        <div v-show="activeTab === 'chunks'">
          <p
            v-if="chunks.length === 0"
            class="py-8 text-center text-sm text-muted-foreground"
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
                  ? 'border-primary/40 bg-primary/5'
                  : 'border-border'
              "
            >
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="min-w-0 truncate text-muted-foreground">
                  #{{ item.seq }} {{ item.headingPath || '正文' }}
                  <template v-if="pageLabel(item)">
                    · {{ pageLabel(item) }}</template>
                </span>
                <span class="shrink-0 text-muted-foreground">
                  {{ item.tokenCount }} token
                </span>
              </div>
              <p class="mt-2 whitespace-pre-wrap text-sm text-foreground">
                {{ item.content }}
              </p>
            </div>
          </div>
        </div>
      </template>
    </div>
  </Drawer>
</template>
