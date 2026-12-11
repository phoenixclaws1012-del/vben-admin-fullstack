<script lang="ts" setup>
import type { AgentArtifact } from '@vben/contracts';

import type { AgentUIMessage } from '../types';

import type { AgentAttachmentMeta } from '#/api/agent';

import { computed, onMounted, ref } from 'vue';

import { VbenAvatar } from '@vben/common-ui';
import { Check, Copy } from '@vben/icons';
import { preferences } from '@vben/preferences';

import { Alert, Tag } from 'antdv-next';

import { message as messageApi } from '#/utils/message';

import { DEGRADED_META } from '../../shared/status';
import ArtifactChart from './artifact-chart.vue';
import ArtifactCitation from './artifact-citation.vue';
import ArtifactTable from './artifact-table.vue';
import ToolApproval from './tool-approval.vue';
import ToolCall from './tool-call.vue';

/**
 * 单条消息渲染。
 *
 * 先把 parts 归一成有限的展示块（文本 / 工具 / 图表 / 表格 / 错误），
 * 模板里不再判断 AI SDK 的联合类型，未知 part 直接丢弃。
 */
type Block =
  | {
      approvalId: string;
      errorText?: string;
      input?: unknown;
      kind: 'tool';
      name: string;
      output?: unknown;
      state: string;
    }
  | {
      citations: Extract<AgentArtifact, { type: 'citation' }>[];
      kind: 'citation';
    }
  | { kind: 'attachment'; meta: AgentAttachmentMeta }
  | { kind: 'chart'; spec: Extract<AgentArtifact, { type: 'chart' }> }
  | { kind: 'error'; message: string }
  | { kind: 'table'; artifact: Extract<AgentArtifact, { type: 'table' }> }
  | { kind: 'text'; segments: TextSegment[]; streaming: boolean };

/** 文本块内的普通段落或 Markdown 表格 */
type TextSegment =
  | { headers: string[]; kind: 'table'; rows: string[][] }
  | { kind: 'text'; text: string };

const props = defineProps<{ message: AgentUIMessage }>();

const emit = defineEmits<{
  approval: [payload: { approved: boolean; id: string }];
}>();

const isUser = computed(() => props.message.role === 'user');

const degraded = computed(() => props.message.metadata?.degraded === true);

const agentAlt = computed(() => props.message.metadata?.agentKey || 'Agent');

/** 历史消息携带 createTime；流式新消息用挂载时间兜底 */
const mountedAt = ref('');

onMounted(() => {
  mountedAt.value = formatClock(new Date());
});

function formatClock(date: Date): string {
  const hour = `${date.getHours()}`.padStart(2, '0');
  const minute = `${date.getMinutes()}`.padStart(2, '0');
  return `${hour}:${minute}`;
}

const historyTime = computed(() => {
  const record = props.message as AgentUIMessage & { createTime?: string };
  return record.createTime ? formatClock(new Date(record.createTime)) : '';
});

const timeText = computed(() => historyTime.value || mountedAt.value);

/** 聊天区不做完整 Markdown 渲染，先去掉模型常带的轻量标记 */
function cleanText(text: string) {
  return text.replaceAll('**', '').replaceAll('`', '');
}

/** 附件大小展示 */
function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** 解析一行表格：去掉外层管道后按 `|` 切分并去空白 */
function splitRow(line: string): string[] {
  const withoutOuter = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return withoutOuter.split('|').map((cell) => cell.trim());
}

/** 表头分隔行，例如 | --- | --- | */
function isSeparator(line: string): boolean {
  return line.includes('-') && /^\s*\|?[\s:-]+(\|[\s:-]+)+\|?\s*$/.test(line);
}

/**
 * 把模型文本拆成普通段落与 Markdown 表格。
 * 表格用 Vue 插值渲染（自动转义），不使用 v-html，避免塞入未净化内容。
 *
 * @param text 模型输出文本
 */
function parseMarkdown(text: string): TextSegment[] {
  const lines = text.split('\n');
  const segments: TextSegment[] = [];
  let plain: string[] = [];
  let index = 0;

  const flushPlain = () => {
    if (plain.length > 0) {
      segments.push({ kind: 'text', text: plain.join('\n') });
      plain = [];
    }
  };

  while (index < lines.length) {
    const line = lines[index] ?? '';
    const nextLine = lines[index + 1] ?? '';
    if (
      line.includes('|') &&
      index + 1 < lines.length &&
      isSeparator(nextLine)
    ) {
      flushPlain();
      const headers = splitRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? '').includes('|')) {
        rows.push(splitRow(lines[index] ?? ''));
        index += 1;
      }
      segments.push({ headers, kind: 'table', rows });
    } else {
      plain.push(line);
      index += 1;
    }
  }
  flushPlain();
  return segments;
}

const blocks = computed<Block[]>(() => {
  const result: Block[] = [];
  const citations: Block[] = [];
  let lastCitation: null | {
    citations: Extract<AgentArtifact, { type: 'citation' }>[];
    kind: 'citation';
  } = null;
  for (const raw of props.message.parts as unknown[]) {
    const part = raw as Record<string, unknown>;
    const type = String(part.type ?? '');
    if (type === 'text') {
      result.push({
        kind: 'text',
        segments: parseMarkdown(String(part.text ?? '')),
        streaming: part.state === 'streaming',
      });
      continue;
    }
    if (type === 'dynamic-tool' || type.startsWith('tool-')) {
      const approval = part.approval as undefined | { id?: string };
      result.push({
        approvalId: approval?.id ?? '',
        errorText: part.errorText as string | undefined,
        input: part.input,
        kind: 'tool',
        name: type === 'dynamic-tool' ? String(part.toolName) : type.slice(5),
        output: part.output,
        state: String(part.state ?? ''),
      });
      continue;
    }
    if (type === 'data-artifact') {
      const artifact = part.data as AgentArtifact;
      if (artifact.type === 'chart')
        result.push({ kind: 'chart', spec: artifact });
      if (artifact.type === 'table') result.push({ kind: 'table', artifact });
      if (artifact.type === 'citation') {
        if (lastCitation) lastCitation.citations.push(artifact);
        else {
          lastCitation = { citations: [artifact], kind: 'citation' };
          citations.push(lastCitation);
        }
      }
      continue;
    }
    if (type === 'data-error') {
      const data = part.data as { message?: string };
      result.push({
        kind: 'error',
        message: data.message ?? '当前不可用，请稍后再试',
      });
    }
    if (type === 'attachment') {
      result.push({
        kind: 'attachment',
        meta: part.data as AgentAttachmentMeta,
      });
    }
  }
  return [...result, ...citations];
});

const textBlocks = computed(() =>
  blocks.value.filter((block) => block.kind === 'text'),
);

const copySource = computed(() =>
  textBlocks.value
    .map((block) =>
      block.kind === 'text'
        ? block.segments
            .filter((segment) => segment.kind === 'text')
            .map((segment) => cleanText((segment as { text: string }).text))
            .join('\n')
        : '',
    )
    .join('\n')
    .trim(),
);

const copyable = computed(() => copySource.value.length > 0);

const copied = ref(false);

async function copyText() {
  if (!copyable.value) return;
  const text = copySource.value;
  const markCopied = () => {
    copied.value = true;
    messageApi.success('已复制');
    window.setTimeout(() => {
      copied.value = false;
    }, 2000);
  };
  try {
    await navigator.clipboard.writeText(text);
    markCopied();
  } catch {
    // 非安全上下文 / 旧浏览器兜底
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.append(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
      markCopied();
    } catch {
      messageApi.error('复制失败，请手动复制');
    }
  }
}
</script>

<template>
  <div class="message-row flex gap-3 py-3" :class="isUser ? 'justify-end' : ''">
    <VbenAvatar
      v-if="!isUser"
      :src="preferences.app.defaultAvatar"
      :alt="agentAlt"
      class="size-8 shrink-0"
    />

    <div
      class="flex min-w-0 max-w-[80%] flex-col"
      :class="isUser ? 'items-end' : 'items-start'"
    >
      <div
        class="space-y-2 break-words rounded-2xl border px-4 py-3 text-sm"
        :class="
          isUser
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-card text-foreground'
        "
      >
        <div v-if="degraded" class="flex justify-start">
          <Tag :color="DEGRADED_META.tag">{{ DEGRADED_META.label }}</Tag>
        </div>

        <template v-for="(block, index) in blocks" :key="index">
          <template v-if="block.kind === 'text'">
            <template
              v-for="(segment, segmentIndex) in block.segments"
              :key="segmentIndex"
            >
              <p
                v-if="segment.kind === 'text'"
                class="whitespace-pre-wrap break-words"
              >
                {{ cleanText(segment.text) }}
                <span
                  v-if="
                    block.streaming &&
                    segmentIndex === block.segments.length - 1
                  "
                  class="ml-1 inline-flex items-center gap-0.5 align-middle"
                  aria-label="正在生成"
                >
                  <span
                    class="size-1 animate-pulse rounded-full bg-current"
                  ></span>
                  <span
                    class="size-1 animate-pulse rounded-full bg-current"
                    style="animation-delay: 160ms"
                  ></span>
                  <span
                    class="size-1 animate-pulse rounded-full bg-current"
                    style="animation-delay: 320ms"
                  ></span>
                </span>
              </p>

              <div
                v-else
                class="overflow-x-auto rounded-xl border border-border"
              >
                <table class="w-full text-sm">
                  <thead class="bg-muted text-left text-muted-foreground">
                    <tr>
                      <th
                        v-for="(header, headerIndex) in segment.headers"
                        :key="headerIndex"
                        class="px-3 py-2"
                      >
                        {{ header }}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="(row, rowIndex) in segment.rows"
                      :key="rowIndex"
                      class="border-t border-border"
                    >
                      <td
                        v-for="(cell, cellIndex) in row"
                        :key="cellIndex"
                        class="break-words px-3 py-2"
                      >
                        {{ cell }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>
          </template>

          <template v-else-if="block.kind === 'tool'">
            <ToolCall
              :error-text="block.errorText"
              :input="block.input"
              :name="block.name"
              :output="block.output"
              :state="block.state"
            />
            <ToolApproval
              v-if="block.state === 'approval-requested' && block.approvalId"
              :approval-id="block.approvalId"
              :tool-name="block.name"
              @respond="emit('approval', $event)"
            />
          </template>

          <ArtifactChart
            v-else-if="block.kind === 'chart'"
            :spec="block.spec"
          />

          <ArtifactTable
            v-else-if="block.kind === 'table'"
            :artifact-id="block.artifact.artifactId"
            :columns="block.artifact.columns"
            :preview="block.artifact.preview"
            :row-count="block.artifact.rowCount"
          />

          <div
            v-else-if="block.kind === 'attachment'"
            class="flex flex-wrap items-center gap-2"
          >
            <span
              class="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs"
            >
              <span
                class="inline-flex size-2 shrink-0 rounded-full"
                :class="
                  block.meta.kind === 'image' ? 'bg-primary' : 'bg-success'
                "
              ></span>
              <span class="max-w-[160px] truncate">{{ block.meta.name }}</span>
              <span class="text-muted-foreground">
                {{ formatSize(block.meta.size) }}
              </span>
            </span>
          </div>

          <ArtifactCitation
            v-else-if="block.kind === 'citation'"
            :citations="block.citations"
          />

          <Alert
            v-else-if="block.kind === 'error'"
            :message="block.message"
            show-icon
            type="warning"
          />
        </template>
      </div>

      <div
        class="mt-1 flex items-center gap-2 px-1 text-xs text-muted-foreground"
      >
        <span v-if="timeText">{{ timeText }}</span>
        <button
          v-if="copyable"
          class="inline-flex items-center gap-1 transition-colors hover:text-foreground"
          type="button"
          @click="copyText"
        >
          <Check v-if="copied" class="size-3" />
          <Copy v-else class="size-3" />
          {{ copied ? '已复制' : '复制' }}
        </button>
      </div>
    </div>

    <VbenAvatar
      v-if="isUser"
      :src="preferences.app.defaultAvatar"
      alt="我"
      class="size-8 shrink-0"
    />
  </div>
</template>

<style scoped>
.message-row {
  animation: message-fade-in 0.2s ease-out;
}

@keyframes message-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .message-row {
    animation: none;
  }
}
</style>
