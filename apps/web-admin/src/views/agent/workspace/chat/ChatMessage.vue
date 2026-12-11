<script lang="ts" setup>
import type { AgentArtifact } from '@vben/contracts';

import type { AgentUIMessage } from '../types';
import type { BlockOrGroup, TextSegmentText } from './model';

import { computed, onMounted, ref } from 'vue';

import { VbenAvatar } from '@vben/common-ui';
import { Check, Copy } from '@vben/icons';
import { preferences } from '@vben/preferences';

import { Alert, Tag } from 'antdv-next';

import { message as messageApi } from '#/utils/message';

import { DEGRADED_META } from '../../shared/status';
import ArtifactChart from '../components/artifact-chart.vue';
import ArtifactCitation from '../components/artifact-citation.vue';
import ArtifactTable from '../components/artifact-table.vue';
import ChatAttachmentChip from './ChatAttachmentChip.vue';
import ChatToolGroup from './ChatToolGroup.vue';
import {
  buildCopyText,
  cleanText,
  groupToolBlocks,
  normalizeParts,
} from './model';

/**
 * 单条消息：用户 / 助手气泡、头像、时间、复制、附件 chip、
 * 文本 / 表格 / 图表 / 引用 / 错误。块归一与分组由 `model.ts` 纯函数完成。
 */
const props = defineProps<{ message: AgentUIMessage }>();

const emit = defineEmits<{
  approval: [payload: { approved: boolean; id: string }];
}>();

const isUser = computed(() => props.message.role === 'user');
const degraded = computed(() => props.message.metadata?.degraded === true);
const agentAlt = computed(() => props.message.metadata?.agentKey || 'Agent');

const blocks = computed<BlockOrGroup[]>(() =>
  groupToolBlocks(normalizeParts(props.message.parts as unknown[])),
);

const copySource = computed(() =>
  buildCopyText(normalizeParts(props.message.parts as unknown[])),
);
const copyable = computed(() => copySource.value.length > 0);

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

type ChartSpec = Extract<AgentArtifact, { type: 'chart' }>;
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
          <!-- 文本 / Markdown 表格 -->
          <template v-if="block.kind === 'text'">
            <template
              v-for="(segment, segmentIndex) in block.segments"
              :key="segmentIndex"
            >
              <p
                v-if="segment.kind === 'text'"
                class="whitespace-pre-wrap break-words"
              >
                {{ cleanText((segment as TextSegmentText).text) }}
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

          <!-- 工具分组 -->
          <ChatToolGroup
            v-else-if="block.kind === 'tool-group'"
            :tools="block.tools"
            @approval="emit('approval', $event)"
          />

          <!-- 图表 / 表格 / 附件 / 引用 -->
          <ArtifactChart
            v-else-if="block.kind === 'chart'"
            :spec="block.spec as ChartSpec"
          />
          <ArtifactTable
            v-else-if="block.kind === 'table'"
            :artifact-id="block.artifact.artifactId"
            :columns="block.artifact.columns"
            :preview="block.artifact.preview"
            :row-count="block.artifact.rowCount"
          />
          <ChatAttachmentChip
            v-else-if="block.kind === 'attachment'"
            :meta="block.meta"
            :removable="false"
          />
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
